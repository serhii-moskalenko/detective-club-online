"use strict";
// Detective Club Online — companion server. No dependencies: Node's http only.
// Live updates go out as Server-Sent Events; actions come in as JSON POSTs.
const http = require("http");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const game = require("../web/rules");

// options: environment variables or --port / --host / --data / --log arguments
const arg = n => { const i = process.argv.indexOf("--" + n); return i > 0 ? process.argv[i + 1] : undefined; };
const PORT = Number(arg("port") || process.env.PORT) || 8788;
const HOST = arg("host") || process.env.HOST || "0.0.0.0";
const DATA_DIR = path.resolve(arg("data") || process.env.DATA_DIR || path.join(__dirname, "data"));
const LOG_FILE = arg("log") || process.env.LOG_FILE;
if (LOG_FILE) {
  fs.mkdirSync(path.dirname(path.resolve(LOG_FILE)), { recursive: true });
  const out = fs.createWriteStream(LOG_FILE, { flags: "a" });
  const stamp = () => new Date().toISOString();
  for (const k of ["log", "warn", "error"]) console[k] = (...a) => out.write(`${stamp()} ${k} ${a.map(x => (x instanceof Error ? x.stack : String(x))).join(" ")}\n`);
}
process.on("uncaughtException", e => { console.error("uncaught", e); process.exit(1); });
const DATA_FILE = path.join(DATA_DIR, "rooms.json");
const WEB_DIR = path.join(__dirname, "..", "web");
const ROOM_TTL_MS = 24 * 3600 * 1000;
const HOST_HANDOVER_MS = 60 * 1000;
const MAX_ROOMS = 300;
const MAX_BODY = 4096;
const PREFIX = "/detective";
const HEARTBEAT_MS = Number(process.env.HEARTBEAT_MS) || 15000;   // tests make it short

const rooms = new Map();        // code -> room
const conns = new Map();        // code -> Set<{res, pid}>
const rng = () => crypto.randomInt(0, 2 ** 32) / 2 ** 32;
const now = () => Date.now();

/* ---------- persistence ---------- */
function load() {
  try {
    const data = JSON.parse(fs.readFileSync(DATA_FILE, "utf8"));
    for (const r of data.rooms || []) {
      game.onLoad(r, now());
      rooms.set(r.code, r);
    }
    for (const [tok, v] of Object.entries(data.tokens || {})) tokens.set(tok, v);
    console.log(`Loaded ${rooms.size} room(s).`);
  } catch (e) { if (e.code !== "ENOENT") console.warn("Could not read saved rooms:", e.message); }
}
const tokens = new Map();       // secret token -> public player id (one id per device, reused across rooms)
let saveTimer = null, savePendingSince = 0;
// debounced, but never postponed for more than 5 s while the game is busy
function save() {
  clearTimeout(saveTimer);
  if (!savePendingSince) savePendingSince = now();
  saveTimer = setTimeout(() => {
    savePendingSince = 0;
    try {
      fs.mkdirSync(DATA_DIR, { recursive: true });
      const tmp = DATA_FILE + ".tmp";
      fs.writeFileSync(tmp, JSON.stringify({ rooms: [...rooms.values()], tokens: Object.fromEntries(tokens) }));
      fs.renameSync(tmp, DATA_FILE);
    } catch (e) { console.warn("Save failed:", e.message); }
  }, now() - savePendingSince > 5000 ? 0 : 1500);
}

/* ---------- helpers ---------- */
// four digits: easy to say across the table
function newCode() {
  for (let i = 0; i < 1000; i++) {
    const c = String(crypto.randomInt(1000, 10000));
    if (!rooms.has(c)) return c;
  }
  throw new game.GameError("serverFull");
}
// a known device keeps its id; a new one gets an id now and a token only once it is really in a room
function identify(token) {
  if (typeof token === "string" && /^[a-f0-9]{32}$/.test(token) && tokens.has(token)) return { token, pid: tokens.get(token), known: true };
  return { token: crypto.randomBytes(16).toString("hex"), pid: crypto.randomBytes(6).toString("hex"), known: false };
}
// simple per-address limits for the public URL. Behind Tailscale Funnel the address comes in X-Forwarded-For;
// the proxy appends the real one last, anything before it was sent by the caller and can be forged.
const hits = new Map();
function clientIp(req) {
  const xff = String(req.headers["x-forwarded-for"] || "").split(",").map(x => x.trim()).filter(Boolean);
  return xff[xff.length - 1] || req.socket.remoteAddress || "?";
}
function bucket(key, max) {
  const t = now();
  const list = (hits.get(key) || []).filter(x => t - x < 10 * 60 * 1000);
  if (list.length >= max) throw new game.GameError("tooMany");
  list.push(t); hits.set(key, list);
}
function limit(req, kind, max) { bucket(kind + "|" + clientIp(req), max); }
// wrong room codes: per address, and in total, so 4-digit codes cannot be scanned from many addresses either
function badCode(req) { limit(req, "badcode", 30); bucket("badcode|*", 300); }
function send(res, code, obj) {
  res.writeHead(code, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", ...cors() });
  res.end(JSON.stringify(obj));
}
function cors() {
  return { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Methods": "GET, POST, OPTIONS", "Access-Control-Allow-Headers": "Content-Type" };
}
function readBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0; const chunks = [];
    req.on("data", c => { size += c.length; if (size > MAX_BODY) { reject(new game.GameError("badRequest")); req.destroy(); } else chunks.push(c); });
    req.on("end", () => {
      let v;
      try { v = chunks.length ? JSON.parse(Buffer.concat(chunks).toString("utf8")) : {}; } catch (e) { return reject(new game.GameError("badRequest")); }
      if (!v || typeof v !== "object" || Array.isArray(v)) return reject(new game.GameError("badRequest"));
      resolve(v);
    });
    req.on("error", reject);
  });
}
const live = res => !res.writableEnded && !res.destroyed;
function sse(res, text) { if (live(res)) res.write(text); }
function broadcast(room) {
  const set = conns.get(room.code);
  if (set) {
    const t = now();
    for (const c of [...set]) {
      if (!live(c.res)) { set.delete(c); continue; }
      if (!game.has(room.players, c.pid)) { sse(c.res, `data: {"kicked":true}\n\n`); c.res.end(); set.delete(c); continue; }
      sse(c.res, `data: ${JSON.stringify(game.view(room, c.pid, t))}\n\n`);
    }
    if (!set.size) conns.delete(room.code);
  }
  save();
}
function setOnline(room, pid) {
  const set = conns.get(room.code);
  const on = !!set && [...set].some(c => c.pid === pid);
  const p = room.players[pid];
  if (p && p.online !== on) { p.online = on; p.lastSeen = now(); room.version += 1; return true; }
  return false;
}

/* ---------- API ---------- */
async function api(req, res, url) {
  if (req.method === "GET" && url.pathname === "/api/health") return send(res, 200, { ok: true, rooms: rooms.size, client: req.headers["x-forwarded-for"] ? "forwarded" : "direct" });
  if (req.method === "GET" && url.pathname === "/api/check") {
    const room = rooms.get(url.searchParams.get("code") || "");
    const pid = tokens.get(url.searchParams.get("token") || "");
    if (!room) badCode(req);
    return send(res, 200, { ok: true, room: !!room, member: !!(room && pid && game.has(room.players, pid)) });
  }

  if (req.method === "GET" && url.pathname === "/api/events") {
    const room = rooms.get(url.searchParams.get("code") || "");
    const tok = url.searchParams.get("token") || "";
    const pid = tokens.get(tok);
    if (!room || !pid || !game.has(room.players, pid)) return send(res, 404, { ok: false, error: "notInRoom" });
    res.writeHead(200, { "Content-Type": "text/event-stream; charset=utf-8", "Cache-Control": "no-cache, no-transform", Connection: "keep-alive", "X-Accel-Buffering": "no", ...cors() });
    res.write(`retry: 2000\n\n`);
    const c = { res, pid };
    if (!conns.has(room.code)) conns.set(room.code, new Set());
    const mine = [...conns.get(room.code)].filter(x => x.pid === pid);
    if (mine.length >= 3) { conns.get(room.code).delete(mine[0]); mine[0].res.end(); }   // at most 3 streams per player
    conns.get(room.code).add(c);
    setOnline(room, pid);
    broadcast(room);
    const hb = setInterval(() => sse(res, `event: ping\ndata: {}\n\n`), HEARTBEAT_MS);
    res.on("error", () => {});
    let closed = false;
    const onClose = () => {
      if (closed) return;
      closed = true;
      clearInterval(hb);
      const set = conns.get(room.code);
      if (set) { set.delete(c); if (!set.size) conns.delete(room.code); }
      if (rooms.has(room.code) && setOnline(room, pid)) broadcast(room);
    };
    req.on("close", onClose);
    res.on("close", onClose);
    return;
  }

  if (req.method !== "POST") return send(res, 404, { ok: false, error: "notFound" });
  const body = await readBody(req);

  if (url.pathname === "/api/create") {
    if (rooms.size >= MAX_ROOMS) throw new game.GameError("serverFull");
    limit(req, "create", 15);
    const { token, pid } = identify(body.token);
    const room = game.createRoom(newCode(), pid, body.name, now());
    tokens.set(token, pid);
    rooms.set(room.code, room);
    save();
    return send(res, 200, { ok: true, code: room.code, token, pid });
  }
  if (url.pathname === "/api/join") {
    const room = rooms.get(String(body.code || "").trim());
    if (body.token != null && typeof body.token !== "string") throw new game.GameError("badRequest");   // a new phone sends null
    if (!room) { badCode(req); throw new game.GameError("noRoom"); }
    const { token, pid } = identify(body.token);
    if (!room.players[pid]) {
      game.addPlayer(room, pid, body.name, now());
    } else if (body.name) { const nm = game.cleanText(body.name, game.MAX_NAME); if (nm) room.players[pid].name = nm; room.version += 1; }
    tokens.set(token, pid);
    broadcast(room);
    return send(res, 200, { ok: true, code: room.code, token, pid });
  }
  if (url.pathname === "/api/action") {
    const room = rooms.get(String(body.code || ""));
    const pid = typeof body.token === "string" ? tokens.get(body.token) : undefined;
    if (!room || !pid) throw new game.GameError("noRoom");
    const before = room.version;
    try { game.act(room, pid, body, now(), rng); }
    finally {
      if (room.version !== before) broadcast(room);
      if (!Object.keys(room.players).length) { rooms.delete(room.code); save(); }   // the last player left
    }
    return send(res, 200, { ok: true });
  }
  return send(res, 404, { ok: false, error: "notFound" });
}

/* ---------- static files (the web client) ---------- */
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".svg": "image/svg+xml", ".png": "image/png", ".json": "application/json", ".webmanifest": "application/manifest+json", ".ico": "image/x-icon" };
function serveStatic(req, res, url) {
  let rel;
  try { rel = decodeURIComponent(url.pathname); } catch (e) { res.writeHead(400); return res.end(); }
  if (rel.endsWith("/")) rel += "index.html";
  const file = path.normalize(path.join(WEB_DIR, rel));
  if (!file.startsWith(WEB_DIR + path.sep)) { res.writeHead(403); return res.end(); }
  fs.readFile(file, (err, buf) => {
    if (err) { res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" }); return res.end("Not found"); }
    res.writeHead(200, { "Content-Type": TYPES[path.extname(file)] || "application/octet-stream", "Cache-Control": "no-cache" });
    res.end(buf);
  });
}

const server = http.createServer(async (req, res) => {
  let url;
  try { url = new URL(req.url, "http://localhost"); } catch (e) { res.writeHead(400); return res.end(); }
  // the public address shares a host name with another game: https://<host>/detective/... (with or without the prefix)
  if (url.pathname === PREFIX) url.pathname = "/";
  else if (url.pathname.startsWith(PREFIX + "/")) url.pathname = url.pathname.slice(PREFIX.length);
  if (req.method === "OPTIONS") { res.writeHead(204, cors()); return res.end(); }
  try {
    if (url.pathname.startsWith("/api/")) return await api(req, res, url);
    if (req.method === "GET") return serveStatic(req, res, url);
    res.writeHead(405); res.end();
  } catch (e) {
    if (e instanceof game.GameError) return send(res, 400, { ok: false, error: e.code });
    console.error(e);
    send(res, 500, { ok: false, error: "serverError" });
  }
});

/* ---------- housekeeping: timers, host handover, old rooms ---------- */
setInterval(() => {
  const t = now();
  for (const room of rooms.values()) {
    let changed = false;
    const host = room.players[room.hostId];
    if (host && !host.online && t - (host.lastSeen || room.updatedAt) > HOST_HANDOVER_MS) {
      const next = Object.values(room.players).filter(p => p.online).sort((a, b) => a.joinedAt - b.joinedAt)[0];
      if (next) { room.hostId = next.id; room.version += 1; changed = true; }
    }
    if (changed) broadcast(room);
    // empty lobbies go after 30 min, rooms with a game after 24 h without activity
    const ttl = room.game ? ROOM_TTL_MS : 30 * 60 * 1000;
    if (!conns.has(room.code) && t - room.updatedAt > ttl) { rooms.delete(room.code); save(); }
  }
}, 1000);
// forget device tokens that no longer belong to any room, and old rate-limit entries
setInterval(() => {
  const live = new Set();
  for (const r of rooms.values()) for (const id of Object.keys(r.players)) live.add(id);
  for (const [tok, pid] of tokens) if (!live.has(pid)) tokens.delete(tok);
  const t = now();
  for (const [k, list] of hits) if (!list.some(x => t - x < 10 * 60 * 1000)) hits.delete(k);
  save();
}, 10 * 60 * 1000);

load();
server.listen(PORT, HOST, () => {
  const nets = require("os").networkInterfaces();
  const ips = Object.values(nets).flat().filter(n => n && n.family === "IPv4" && !n.internal).map(n => n.address);
  console.log(`Detective Club Online: http://localhost:${PORT}`);
  for (const ip of ips) console.log(`  local network: http://${ip}:${PORT}`);
});
module.exports = server;
