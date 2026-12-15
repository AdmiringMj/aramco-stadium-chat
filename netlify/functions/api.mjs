// Scoreboard, answer checking and live light control for "ولّع الملعب".
// Set an environment variable ADMIN_KEY in Netlify (Site configuration › Environment variables).
import { getStore } from "@netlify/blobs";

// Answers live in the CHALLENGE_ANSWERS environment variable (JSON array of arrays), never in the code.
const env = k => (globalThis.Netlify?.env?.get?.(k)) || process.env[k] || "";
const LEVELS = 7;
const answers = () => { try { const a = JSON.parse(env("CHALLENGE_ANSWERS")); return Array.isArray(a) && a.length === LEVELS ? a : null; } catch { return null; } };

function norm(s) {
  s = String(s || "").replace(/[ً-ْٰـ]/g, "");
  s = s.replace(/[٠-٩]/g, c => c.charCodeAt(0) - 0x0660).replace(/[۰-۹]/g, c => c.charCodeAt(0) - 0x06F0);
  s = s.replace(/[أإآٱ]/g, "ا").replace(/ة/g, "ه").replace(/ى/g, "ي").replace(/ؤ/g, "و").replace(/ئ/g, "ي").toLowerCase();
  return s.replace(/[\s.,\-_:'"،؛!؟?()«»]/g, "");
}
const json = (d, status = 200) => new Response(JSON.stringify(d), { status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", "access-control-allow-origin": "*" } });
const clean = (s, n) => String(s || "").replace(/[<>]/g, "").trim().slice(0, n);
const rid = () => crypto.randomUUID().replace(/-/g, "");
const top = b => b.slice(0, 50).map((e, i) => ({ rank: i + 1, pid: e.pid, name: e.name, handle: e.handle, ms: e.ms, tries: e.tries }));
const sortBoard = b => b.sort((a, c) => a.ms - c.ms || a.tries - c.tries || a.at - c.at);
const validDesign = d => d && [["pe", 7], ["pc", 8], ["se", 5], ["sc", 8], ["bc", 8], ["rc", 8]].every(([k, m]) => Number.isInteger(d[k]) && d[k] >= 0 && d[k] <= m);
const CACHE = { t: 0, b: [] };
const adminKey = () => env("ADMIN_KEY");

export default async (req) => {
  if (req.method === "OPTIONS") return json({});
  const url = new URL(req.url);
  const path = url.pathname.replace(/^\/api\/?/, "").replace(/\/$/, "");
  const store = getStore({ name: "challenge", consistency: "strong" });
  const body = req.method === "POST" ? await req.json().catch(() => ({})) : {};
  const now = Date.now();
  const getS = async sid => (typeof sid === "string" && /^[a-f0-9]{32}$/.test(sid)) ? await store.get("s/" + sid, { type: "json" }) : null;
  const board = async () => {
    if (CACHE.t && now - CACHE.t < 2500) return CACHE.b.slice();
    const { blobs } = await store.list({ prefix: "b/" });
    const rows = (await Promise.all(blobs.map(x => store.get(x.key, { type: "json" })))).filter(Boolean);
    sortBoard(rows); CACHE.t = now; CACHE.b = rows; return rows.slice();
  };
  const state = async () => (await store.get("state", { type: "json" })) || { status: "open", winner: null };

  try {
    if (path === "start" && req.method === "POST") {
      const st = await state();
      if (st.status === "closed") return json({ error: "closed" }, 403);
      const sid = rid(), pid = rid().slice(0, 10);
      await store.setJSON("s/" + sid, { start: now, lv: 0, tries: Array(LEVELS).fill(0), fin: 0, last: 0, pid });
      return json({ sid, pid, lv: 0 });
    }
    if (path === "check" && req.method === "POST") {
      const s = await getS(body.sid);
      if (!s) return json({ error: "nosession" }, 404);
      if (s.lv >= LEVELS) return json({ ok: true, lv: s.lv });
      if (now - s.last < 900) return json({ error: "slow" }, 429);
      s.last = now;
      const A = answers();
      if (!A) return json({ error: "config" }, 500);
      const lv = s.lv, ok = A[lv].map(norm).includes(norm(body.answer));
      if (ok) { s.lv++; if (s.lv === LEVELS) s.fin = now; } else s.tries[lv]++;
      await store.setJSON("s/" + body.sid, s);
      return json({ ok, lv: s.lv, tries: s.tries[lv] || 0, ms: s.fin ? s.fin - s.start : now - s.start });
    }
    if (path === "finish" && req.method === "POST") {
      const s = await getS(body.sid);
      if (!s || s.lv < LEVELS) return json({ error: "notdone" }, 400);
      const name = clean(body.name, 30);
      if (!name) return json({ error: "name" }, 400);
      const prev = await store.get("b/" + body.sid, { type: "json" });
      const e = { sid: body.sid, pid: s.pid, ms: s.fin - s.start, tries: s.tries.reduce((a, c) => a + c, 0), at: prev ? prev.at : now, name, handle: clean(body.handle, 30) };
      await store.setJSON("b/" + body.sid, e);
      CACHE.t = 0;
      const b = (await board()).filter(x => x.sid !== e.sid); b.push(e); sortBoard(b);
      return json({ rank: b.findIndex(x => x.sid === e.sid) + 1, total: b.length, board: top(b), pid: e.pid });
    }
    if (path === "board") {
      const [b, st] = await Promise.all([board(), state()]);
      return json({ board: top(b), total: b.length, status: st.status, winner: st.winner ? { pid: st.winner.pid, name: st.winner.name } : null });
    }
    if (path === "live") {
      const st = await state();
      return json({ status: st.status, winner: st.winner ? { pid: st.winner.pid, name: st.winner.name } : null, design: st.design || null, updated: st.updated || 0 });
    }
    if (path === "design" && req.method === "POST") {
      const st = await state();
      if (!st.winner || st.winner.sid !== body.sid || st.status !== "live") return json({ error: "notwinner" }, 403);
      if (!validDesign(body.design)) return json({ error: "design" }, 400);
      st.design = body.design; st.updated = now;
      await store.setJSON("state", st);
      return json({ ok: true });
    }
    if (path === "admin" && req.method === "POST") {
      const key = adminKey();
      if (!key || body.key !== key) return json({ error: "key" }, 401);
      const st = await state(), b = await board();
      if (body.action === "check") return json({ ok: true });
      if (body.action === "announce") {
        const e = b.find(x => x.pid === body.pid);
        if (!e) return json({ error: "nopid" }, 404);
        await store.setJSON("state", { status: "live", winner: { sid: e.sid, pid: e.pid, name: e.name }, design: null, updated: now });
        return json({ ok: true });
      }
      if (body.action === "stop") { st.status = "ended"; await store.setJSON("state", st); return json({ ok: true }); }
      if (body.action === "close") { st.status = "closed"; await store.setJSON("state", st); return json({ ok: true }); }
      if (body.action === "open") { await store.setJSON("state", { status: "open", winner: null }); return json({ ok: true }); }
      if (body.action === "remove") { const e = b.find(x => x.pid === body.pid); if (e) await store.delete("b/" + e.sid); CACHE.t = 0; return json({ ok: true }); }
      if (body.action === "reset") { await Promise.all(b.map(e => store.delete("b/" + e.sid))); CACHE.t = 0; await store.setJSON("state", { status: "open", winner: null }); return json({ ok: true }); }
      return json({ error: "action" }, 400);
    }
    return json({ error: "notfound" }, 404);
  } catch (err) {
    return json({ error: "server", detail: String(err && err.message || err) }, 500);
  }
};

export const config = { path: "/api/*" };
