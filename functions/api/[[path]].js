// Cloudflare Pages Function for "ولّع الملعب": answers, timing, scoreboard and live light control.
// Bindings (Pages project › Settings):
//   DB                 D1 database binding
//   ADMIN_KEY          variable: the admin page password
//   CHALLENGE_ANSWERS  variable: JSON array of 7 arrays of accepted answers
const LEVELS = 7;

function norm(s) {
  s = String(s || "").replace(/[ً-ْٰـ]/g, "");
  s = s.replace(/[٠-٩]/g, c => c.charCodeAt(0) - 0x0660).replace(/[۰-۹]/g, c => c.charCodeAt(0) - 0x06F0);
  s = s.replace(/[أإآٱ]/g, "ا").replace(/ة/g, "ه").replace(/ى/g, "ي").replace(/ؤ/g, "و").replace(/ئ/g, "ي").toLowerCase();
  return s.replace(/[\s.,\-_:'"،؛!؟?()«»]/g, "");
}
const json = (d, status = 200) => new Response(JSON.stringify(d), { status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" } });
const clean = (s, n) => String(s || "").replace(/[<>]/g, "").trim().slice(0, n);
const rid = () => crypto.randomUUID().replace(/-/g, "");
const validDesign = d => d && [["pe", 7], ["pc", 8], ["se", 5], ["sc", 8], ["bc", 8], ["rc", 8]].every(([k, m]) => Number.isInteger(d[k]) && d[k] >= 0 && d[k] <= m);

let ready = false;
async function init(db) {
  if (ready) return;
  await db.batch([
    db.prepare("CREATE TABLE IF NOT EXISTS sessions (sid TEXT PRIMARY KEY, pid TEXT, start INTEGER, lv INTEGER, tries TEXT, fin INTEGER, last INTEGER)"),
    db.prepare("CREATE TABLE IF NOT EXISTS board (sid TEXT PRIMARY KEY, pid TEXT, name TEXT, handle TEXT, ms INTEGER, tries INTEGER, at INTEGER)"),
    db.prepare("CREATE TABLE IF NOT EXISTS state (id INTEGER PRIMARY KEY, data TEXT)")
  ]);
  ready = true;
}

export async function onRequest({ request, env, params }) {
  const db = env.DB;
  if (!db) return json({ error: "config", detail: "DB binding missing" }, 500);
  await init(db);
  const path = (Array.isArray(params.path) ? params.path.join("/") : String(params.path || "")).replace(/\/$/, "");
  const body = request.method === "POST" ? await request.json().catch(() => ({})) : {};
  const now = Date.now();

  const getS = async sid => (typeof sid === "string" && /^[a-f0-9]{32}$/.test(sid))
    ? await db.prepare("SELECT * FROM sessions WHERE sid=?").bind(sid).first() : null;
  const getState = async () => {
    const r = await db.prepare("SELECT data FROM state WHERE id=1").first();
    return r ? JSON.parse(r.data) : { status: "open", winner: null };
  };
  const setState = st => db.prepare("INSERT OR REPLACE INTO state (id, data) VALUES (1, ?)").bind(JSON.stringify(st)).run();
  const board = async () => {
    const { results } = await db.prepare("SELECT pid, name, handle, ms, tries FROM board ORDER BY ms ASC, tries ASC, at ASC LIMIT 50").all();
    const c = await db.prepare("SELECT COUNT(*) AS n FROM board").first();
    return { list: results.map((e, i) => ({ rank: i + 1, ...e })), total: c ? c.n : 0 };
  };
  const pubWinner = st => st.winner ? { pid: st.winner.pid, name: st.winner.name } : null;

  try {
    if (path === "start" && request.method === "POST") {
      const st = await getState();
      if (st.status === "closed") return json({ error: "closed" }, 403);
      const sid = rid(), pid = rid().slice(0, 10);
      await db.prepare("INSERT INTO sessions (sid, pid, start, lv, tries, fin, last) VALUES (?, ?, ?, 0, ?, 0, 0)").bind(sid, pid, now, JSON.stringify(Array(LEVELS).fill(0))).run();
      return json({ sid, pid, lv: 0 });
    }
    if (path === "check" && request.method === "POST") {
      const s = await getS(body.sid);
      if (!s) return json({ error: "nosession" }, 404);
      if (s.lv >= LEVELS) return json({ ok: true, lv: s.lv });
      if (now - s.last < 900) return json({ error: "slow" }, 429);
      let A; try { A = JSON.parse(env.CHALLENGE_ANSWERS || ""); } catch { A = null; }
      if (!Array.isArray(A) || A.length !== LEVELS) return json({ error: "config" }, 500);
      const tries = JSON.parse(s.tries), lv = s.lv, ok = A[lv].map(norm).includes(norm(body.answer));
      let nlv = lv, fin = s.fin;
      if (ok) { nlv = lv + 1; if (nlv === LEVELS) fin = now; } else tries[lv]++;
      await db.prepare("UPDATE sessions SET lv=?, tries=?, fin=?, last=? WHERE sid=?").bind(nlv, JSON.stringify(tries), fin, now, body.sid).run();
      return json({ ok, lv: nlv, tries: tries[lv] || 0, ms: fin ? fin - s.start : now - s.start });
    }
    if (path === "finish" && request.method === "POST") {
      const s = await getS(body.sid);
      if (!s || s.lv < LEVELS) return json({ error: "notdone" }, 400);
      const name = clean(body.name, 30);
      if (!name) return json({ error: "name" }, 400);
      const tries = JSON.parse(s.tries).reduce((a, c) => a + c, 0), ms = s.fin - s.start;
      await db.prepare("INSERT INTO board (sid, pid, name, handle, ms, tries, at) VALUES (?, ?, ?, ?, ?, ?, ?) ON CONFLICT(sid) DO UPDATE SET name=excluded.name, handle=excluded.handle")
        .bind(body.sid, s.pid, name, clean(body.handle, 30), ms, tries, now).run();
      const b = await board();
      const better = await db.prepare("SELECT COUNT(*) AS n FROM board WHERE ms < ? OR (ms = ? AND tries < ?)").bind(ms, ms, tries).first();
      return json({ rank: (better ? better.n : 0) + 1, total: b.total, board: b.list, pid: s.pid });
    }
    if (path === "board") {
      const [b, st] = await Promise.all([board(), getState()]);
      return json({ board: b.list, total: b.total, status: st.status, winner: pubWinner(st) });
    }
    if (path === "live") {
      const st = await getState();
      return json({ status: st.status, winner: pubWinner(st), design: st.design || null, updated: st.updated || 0 });
    }
    if (path === "design" && request.method === "POST") {
      const st = await getState();
      if (!st.winner || st.winner.sid !== body.sid || st.status !== "live") return json({ error: "notwinner" }, 403);
      if (!validDesign(body.design)) return json({ error: "design" }, 400);
      st.design = body.design; st.updated = now;
      await setState(st);
      return json({ ok: true });
    }
    if (path === "admin" && request.method === "POST") {
      if (!env.ADMIN_KEY || body.key !== env.ADMIN_KEY) return json({ error: "key" }, 401);
      const st = await getState();
      if (body.action === "check") return json({ ok: true });
      if (body.action === "announce") {
        const e = await db.prepare("SELECT sid, pid, name FROM board WHERE pid=?").bind(String(body.pid || "")).first();
        if (!e) return json({ error: "nopid" }, 404);
        await setState({ status: "live", winner: { sid: e.sid, pid: e.pid, name: e.name }, design: null, updated: now });
        return json({ ok: true });
      }
      if (body.action === "stop") { st.status = "ended"; await setState(st); return json({ ok: true }); }
      if (body.action === "close") { st.status = "closed"; await setState(st); return json({ ok: true }); }
      if (body.action === "open") { await setState({ status: "open", winner: null }); return json({ ok: true }); }
      if (body.action === "remove") { await db.prepare("DELETE FROM board WHERE pid=?").bind(String(body.pid || "")).run(); return json({ ok: true }); }
      if (body.action === "reset") { await db.batch([db.prepare("DELETE FROM board"), db.prepare("DELETE FROM sessions")]); await setState({ status: "open", winner: null }); return json({ ok: true }); }
      return json({ error: "action" }, 400);
    }
    return json({ error: "notfound" }, 404);
  } catch (err) {
    return json({ error: "server", detail: String(err && err.message || err) }, 500);
  }
}
