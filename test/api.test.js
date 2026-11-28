"use strict";
// Starts the real server on a spare port and talks to it over HTTP like phones would.
const { spawn } = require("child_process");
const path = require("path"), fs = require("fs"), os = require("os");
const PORT = 18000 + Math.floor(Math.random() * 1000);
const DATA = fs.mkdtempSync(path.join(os.tmpdir(), "dco-"));
const base = `http://127.0.0.1:${PORT}`;
let checks = 0, fails = 0;
const ok = (c, m) => { checks++; console.log((c ? "ok   " : "FAIL ") + m); if (!c) fails++; };
const start = () => new Promise(res => {
  const p = spawn(process.execPath, [path.join(__dirname, "..", "server", "server.js")], { env: { ...process.env, PORT, HOST: "127.0.0.1", DATA_DIR: DATA, HEARTBEAT_MS: "200" } });
  p.stdout.on("data", d => { if (String(d).includes("localhost")) res(p); });
  p.stderr.on("data", d => process.stderr.write(d));
});
const post = (p, b) => fetch(base + p, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(b) }).then(r => r.json());
const act = (code, token, type, extra) => post("/api/action", { code, token, type, ...extra });
// read SSE frames; until() waits for a view that matches
async function stream(code, token, prefix = "") {
  const ctrl = new AbortController();
  const r = await fetch(`${base}${prefix}/api/events?code=${code}&token=${token}`, { signal: ctrl.signal });
  const reader = r.body.getReader(); const dec = new TextDecoder(); let buf = ""; const views = [];
  let waiters = []; const raw = [];
  (async () => { try { for (;;) { const { value, done } = await reader.read(); if (done) break; const chunk = dec.decode(value, { stream: true }); raw.push(chunk); buf += chunk;
    let i; while ((i = buf.indexOf("\n\n")) >= 0) { const frame = buf.slice(0, i); buf = buf.slice(i + 2); const line = frame.split("\n").find(l => l.startsWith("data: ")); if (line) { views.push(JSON.parse(line.slice(6))); waiters.forEach(w => w()); } } } } catch (e) {} })();
  return {
    status: r.status, views, raw, close: () => ctrl.abort(),
    async until(fn, ms = 3000) { const t0 = Date.now(); for (;;) { const v = views.findLast(fn); if (v) return v; if (Date.now() - t0 > ms) return null; await new Promise(r => { waiters.push(r); setTimeout(r, 100); }); waiters = []; } },
  };
}
(async () => {
  let srv = await start();
  ok((await fetch(base + "/api/health").then(r => r.json())).ok === true, "health");
  ok((await fetch(base + "/detective/api/health").then(r => r.json())).ok === true, "health under the /detective prefix (shared Funnel host)");
  const idx = await fetch(base + "/").then(r => r.text());
  ok(idx.includes("Detective Club Online") && idx.includes("app.js"), "serves the web client");
  ok((await fetch(base + "/detective/app.js")).status === 200, "client files under the prefix");
  ok((await fetch(base + "/..%2fserver%2fgame.js")).status !== 200 && (await fetch(base + "/../package.json")).status !== 200, "no files outside web/");
  const opt = await fetch(base + "/api/action", { method: "OPTIONS" });
  ok(opt.status === 204 && opt.headers.get("access-control-allow-origin") === "*", "CORS preflight for GitHub Pages");
  ok((await post("/api/create", { name: "" })).error === "nameRequired", "empty name rejected with a code");
  const bad = await fetch(base + "/api/action", { method: "POST", body: "{not json" }).then(r => r.json());
  ok(bad.ok === false && bad.error === "badRequest", "bad JSON handled");

  const names = ["Оля", "Петро", "Марта", "Андрій", "Ірина"];
  const host = await post("/api/create", { name: names[0] });
  ok(host.ok && /^\d{4}$/.test(host.code), "room created with a 4-digit code " + host.code);
  const code = host.code;
  ok((await post("/api/join", { code: "0000" === code ? "0001" : "0000", name: "X" })).error === "noRoom", "wrong code: noRoom");
  const ps = [host];
  for (const n of names.slice(1)) ps.push(await post("/api/join", { code, name: n }));
  ok(ps.every(p => p.ok && p.token && p.pid), "4 players joined");
  const streams = await Promise.all(ps.map(p => stream(code, p.token)));
  ok(streams.every(s => s.status === 200), "SSE streams open");
  const lob = await streams[0].until(v => v.players.length === 5 && v.players.every(p => p.online));
  ok(!!lob, "host sees all 5 online");
  ok((await act(code, ps[1].token, "start")).error === "hostOnly", "non-host cannot start");
  ok((await act(code, host.token, "start")).ok, "host starts");
  const v0 = await streams[0].until(v => v.game && v.game.phase === "word");
  ok(v0 && v0.game.total === 10, "5 players: 10 rounds by the rules");
  const activeId = v0.game.activeId;
  const ai = ps.findIndex(p => p.pid === activeId);
  const word = "Маяк";
  ok((await act(code, ps[(ai + 1) % 5].token, "word", { word: "Ні" })).error === "activeOnly", "only the active player sets the word");
  ok((await act(code, ps[ai].token, "word", { word })).ok, "active player deals the word");
  const views = await Promise.all(streams.map(s => s.until(v => v.game && v.game.phase === "play")));
  const roles = views.map(v => v.game.role);
  ok(roles.filter(r => r === "conspirator").length === 1 && roles.filter(r => r === "detective").length === 3 && roles[ai] === "active", "roles: 1 conspirator, 3 detectives, 1 active " + roles.join(","));
  const ci = roles.indexOf("conspirator");
  // the conspirator's stream, every byte of it, never carried the word
  await new Promise(r => setTimeout(r, 200));
  ok(!streams[ci].raw.join("").includes(word), "word never sent to the conspirator's phone");
  ok(streams.every((s, i) => i === ci || s.raw.join("").includes(word)), "word sent to everyone else");
  ok(streams.every(s => !s.raw.join("").includes('"conspiratorId"')), "nobody is told who the conspirator is during play");
  const key = views[0].game.key;
  await act(code, ps[ci].token, "opened", { key });
  ok(!!(await streams[0].until(v => v.game && v.game.opened && v.game.opened.length === 1)), "card-opened count reaches others");
  const di = roles.findIndex((r, i) => r === "detective" && i !== 0);
  ok((await act(code, ps[di].token, "reveal")).error === "activeOrHost", "a detective (not host) cannot reveal");
  ok((await act(code, ps[ai].token, "reveal")).ok, "active reveals");
  const rv = await Promise.all(streams.map(s => s.until(v => v.game && v.game.phase === "reveal")));
  ok(rv.every(v => v.game.word === word && v.game.conspiratorId === ps[ci].pid), "everyone sees the word and the conspirator after the reveal");
  ok(rv[0].game.next === ps[(ai + 1) % 5].pid, "next active is the left neighbour (next seat)");

  // reconnect: the server restarts, rooms and tokens survive
  for (const s of streams) s.close();
  await new Promise(r => setTimeout(r, 1800));   // let the debounced save land
  srv.kill(); await new Promise(r => setTimeout(r, 300));
  srv = await start();
  const back = await stream(code, ps[ai].token, "/detective");
  const bv = await back.until(v => v.game && v.game.phase === "reveal");
  ok(!!bv && bv.you.id === ps[ai].pid, "after a server restart the player is back in place (through the prefix)");
  const chk = await fetch(`${base}/api/check?code=${code}&token=${ps[1].token}`).then(r => r.json());
  ok(chk.member === true, "check endpoint: still a member");
  ok((await act(code, ps[ai].token, "next")).ok, "next round");
  const nv = await back.until(v => v.game && v.game.round === 2 && v.game.phase === "word");
  ok(!!nv && nv.game.activeId === ps[(ai + 1) % 5].pid, "round 2: active passed to the left");
  // rejoining with the same token keeps the seat
  const again = await post("/api/join", { code, token: ps[2].token, name: "Марта" });
  ok(again.ok && again.pid === ps[2].pid, "rejoin with the device token keeps the same seat");
  back.close();

  /* holes found in review */
  const nb = await fetch(base + "/api/action", { method: "POST", body: "null" }).then(r => r.json());
  ok(nb.error === "badRequest", "null body refused, server alive");
  const arr = await fetch(base + "/api/join", { method: "POST", body: JSON.stringify({ code, name: "X", token: { a: 1 } }) }).then(r => r.json());
  ok(arr.error === "badRequest", "non-string token refused");
  const fresh = await post("/api/join", { code, name: "Новенький", token: null });
  ok(fresh.ok, "a new phone (token null) can join");
  await act(code, ps[0].token, "kick", { id: fresh.pid });
  ok((await fetch(base + "/%E0%A4%A")).status === 400, "malformed URL: 400, not a server error");
  // forged X-Forwarded-For entries do not reset the wrong-code limit (the real address is the last one)
  let blocked = false;
  for (let i = 0; i < 40 && !blocked; i++) {
    const j = await fetch(base + "/api/check?code=0&token=x", { headers: { "X-Forwarded-For": `10.0.0.${i}, 9.9.9.9` } }).then(r => r.json());
    blocked = j.error === "tooMany";
  }
  ok(blocked, "code scanning through /api/check is limited, forged X-Forwarded-For does not help");
  // a kicked player's open stream is closed, and the heartbeat never writes to it again (that used to be able to crash)
  const room2 = await post("/api/create", { name: "Хост", token: "f".repeat(32) });
  const guest = await post("/api/join", { code: room2.code, name: "Гість" });
  const gs = [await stream(room2.code, guest.token), await stream(room2.code, guest.token), await stream(room2.code, guest.token), await stream(room2.code, guest.token)];
  await act(room2.code, room2.token, "kick", { id: guest.pid });
  await new Promise(r => setTimeout(r, 1200));
  ok((await fetch(base + "/api/health").then(r => r.json()).catch(() => ({}))).ok === true, "server alive after kicking a player with 4 open streams and heartbeats");
  ok(gs.some(s => s.views.some(v => v.kicked)), "kicked player's phone is told");
  gs.forEach(s => s.close());
  // the last player leaving removes the room
  await act(room2.code, room2.token, "quit");
  ok((await post("/api/join", { code: room2.code, name: "Хтось" })).error === "noRoom", "empty room deleted at once");
  srv.kill();
  fs.rmSync(DATA, { recursive: true, force: true });
  console.log(`${checks - fails}/${checks} checks passed`);
  process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
