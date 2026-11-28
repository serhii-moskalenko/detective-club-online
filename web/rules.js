"use strict";
(function () {
// Rules and per-player views. Pure: no network, no timers, no Node-only APIs.
// One file for both modes: the server requires it (multiplayer), the page loads it (one phone passed around).
//
// The table game: each round the active player thinks of a word and writes it in every notebook
// but one, shuffles them and deals them out. The player with the blank notebook is the conspirator;
// nobody, the active player included, knows who it is. The active player's marker passes to the left.
// The game ends when everyone has been active once (6-8 players) or twice (fewer than 6).
// This app replaces the notebooks: the active player types the word, the server picks the conspirator
// at random, and each player gets only what their notebook would show.

const MIN_PLAYERS = 4, MAX_PLAYERS = 8, MAX_NAME = 20, MAX_WORD = 40;

// errors carry a code; the client shows it in the player's language
class GameError extends Error { constructor(code) { super(code); this.code = code; } }
const fail = code => { throw new GameError(code); };

// j. cut by characters, not UTF-16 units, so an emoji is never split in half
function cleanText(s, max) {
  const t = String(s == null ? "" : s).replace(/[\u0000-\u001f\u007f<>]/g, "").replace(/\s+/g, " ").trim();
  return Array.from(t).slice(0, max).join("").trim();
}
const has = (o, k) => typeof k === "string" && Object.prototype.hasOwnProperty.call(o, k);
const seated = room => room.order.filter(id => has(room.players, id));
// rounds as active per player: the rule (1 with 6+ players, 2 with fewer) unless the host chose a number
const turnsPerPlayer = (room, n) => (room.settings.turns === "auto" ? (n >= 6 ? 1 : 2) : Number(room.settings.turns));

function createRoom(code, hostId, hostName, now) {
  const room = {
    code, createdAt: now, updatedAt: now, version: 0, hostId,
    players: {}, order: [], settings: { turns: "auto" }, game: null,
  };
  addPlayer(room, hostId, hostName, now);
  return room;
}
function addPlayer(room, id, name, now) {
  const nm = cleanText(name, MAX_NAME);
  if (!nm) fail("nameRequired");
  if (seated(room).length >= MAX_PLAYERS) fail("roomFull");
  room.players[id] = { id, name: nm, joinedAt: now, online: false, lastSeen: now };
  room.order.push(id);
  room.updatedAt = now; room.version += 1;
  return room.players[id];
}

/* ---------- game flow ---------- */
function newGame(room, rng) {
  const ids = seated(room);
  const first = ids[Math.floor(rng() * ids.length)];   // the rules: first active player at random
  const g = { round: 0, k: turnsPerPlayer(room, ids.length), turns: {}, history: [], activeId: null, phase: "word" };
  beginRound(room, g, first);
  return g;
}
function beginRound(room, g, activeId) {
  g.round += 1;
  g.activeId = activeId;
  g.turns[activeId] = (g.turns[activeId] || 0) + 1;
  dealReset(g);
}
// back to "the active player writes a word": nothing of the old deal survives
function dealReset(g) {
  g.phase = "word"; g.word = null; g.conspiratorId = null; g.participants = []; g.opened = {};
  g.key = null; g.keep = null;
}
// the next active player clockwise (the order is the seating order) who still has a turn to take
function nextActive(room, g) {
  const ids = seated(room);
  if (!ids.length) return null;
  const at = ids.indexOf(g.activeId);
  for (let i = 1; i <= ids.length; i++) {
    const id = ids[(Math.max(at, -1) + i + ids.length) % ids.length];
    if ((g.turns[id] || 0) < g.k) return id;
  }
  return null;
}
// rounds left after this one: every player still owes k turns as active
function roundsTotal(room, g) {
  let left = 0;
  for (const id of seated(room)) left += Math.max(0, g.k - (g.turns[id] || 0));
  return g.round + left;
}
function deal(room, g, word, rng, now) {
  const others = seated(room).filter(id => id !== g.activeId);
  if (others.length < MIN_PLAYERS - 1) fail("tooFewPlayers");
  g.word = word;
  g.participants = others;
  g.conspiratorId = g.keep && others.includes(g.keep) ? g.keep : others[Math.floor(rng() * others.length)];
  g.keep = null;
  g.opened = {};
  g.phase = "play";
  g.key = `${g.round}.${now.toString(36)}`;
}
function finishRound(room, g) {
  const nm = id => (room.players[id] ? room.players[id].name : "—");
  g.history.push({ round: g.round, activeId: g.activeId, activeName: nm(g.activeId), word: g.word, conspiratorId: g.conspiratorId, conspiratorName: nm(g.conspiratorId) });
  g.phase = "reveal";
}

function removePlayer(room, id) {
  const g = room.game;
  let next = g && g.activeId === id ? nextActive(room, g) : null;   // the left neighbour, found while still seated
  if (next === id) next = null;
  delete room.players[id];
  room.order = room.order.filter(x => x !== id);
  if (room.hostId === id) room.hostId = room.order[0] || null;
  if (!g) return;
  delete g.turns[id];
  if (g.activeId === id && g.phase === "reveal") {
    if (next) beginRound(room, g, next); else g.phase = "over";       // the round was finished: go on to the next one
  } else if (g.activeId === id && (g.phase === "word" || g.phase === "play")) {
    if (next) { g.round -= 1; beginRound(room, g, next); } else g.phase = "over";
  } else if (g.phase === "play" && g.participants.includes(id)) {
    g.participants = g.participants.filter(x => x !== id);
    delete g.opened[id];
    // the conspirator left, or too few remain: the round has no point, the active player deals again
    if (g.conspiratorId === id || g.participants.length < MIN_PLAYERS - 1) dealReset(g);
  }
}

function act(room, pid, a, now, rng) {
  if (!has(room.players, pid)) fail("notInRoom");
  const p = room.players[pid];
  const host = room.hostId === pid;
  const g = room.game;
  const bump = () => { room.version += 1; room.updatedAt = now; };
  switch (a.type) {
    case "settings": {
      if (!host) fail("hostOnly");
      if (g) fail("stale");
      if (!["auto", "1", "2", "3"].includes(String(a.turns))) fail("badRequest");
      room.settings.turns = String(a.turns);
      return bump();
    }
    case "move": {   // seating order, so that "to the left" in the app is to the left at the table
      if (!host) fail("hostOnly");
      const i = has(room.players, a.id) ? room.order.indexOf(a.id) : -1, j = i + (Number(a.dir) < 0 ? -1 : 1);
      if (i < 0 || j < 0 || j >= room.order.length) fail("stale");
      [room.order[i], room.order[j]] = [room.order[j], room.order[i]];
      return bump();
    }
    case "kick": {
      if (!host) fail("hostOnly");
      if (a.id === pid || !has(room.players, a.id)) fail("stale");
      removePlayer(room, a.id);
      return bump();
    }
    case "quit": {     // leaving for good: the seat goes, the host role passes on
      removePlayer(room, pid);
      return bump();
    }
    case "start": {
      if (!host) fail("hostOnly");
      if (g && g.phase !== "over") fail("stale");
      if (seated(room).length < MIN_PLAYERS) fail("tooFewPlayers");
      room.game = newGame(room, rng);
      return bump();
    }
    case "word": {
      if (!g || g.phase !== "word") fail("stale");
      if (pid !== g.activeId) fail("activeOnly");
      const word = cleanText(a.word, MAX_WORD);
      if (!word) fail("wordRequired");
      deal(room, g, word, rng, now);
      return bump();
    }
    case "opened": {
      if (!g || g.phase !== "play" || a.key !== g.key || !g.participants.includes(pid) || g.opened[pid]) return;
      g.opened[pid] = true;
      return bump();
    }
    case "reveal": {
      if (!g || g.phase !== "play") fail("stale");
      if (pid !== g.activeId && !host) fail("activeOrHost");
      finishRound(room, g);
      return bump();
    }
    case "redeal": {   // a typo or a word that slipped out: the active player writes a new one
      if (!g || g.phase !== "play") fail("stale");
      if (pid !== g.activeId && !host) fail("activeOrHost");
      const keep = g.conspiratorId;
      dealReset(g);
      g.keep = keep;    // the same player stays the conspirator and never sees either word
      return bump();
    }
    case "skip": {     // the active player is away: the turn passes on and is not counted
      if (!host) fail("hostOnly");
      if (!g || g.phase !== "word") fail("stale");
      const skipped = g.activeId;
      g.turns[skipped] -= 1;
      const next = nextActive(room, g);
      if (!next || next === skipped) { g.turns[skipped] += 1; fail("stale"); }
      g.round -= 1;
      beginRound(room, g, next);
      return bump();
    }
    case "next": {
      if (!g || g.phase !== "reveal") fail("stale");
      if (pid !== g.activeId && !host) fail("activeOrHost");
      const next = nextActive(room, g);
      if (next) beginRound(room, g, next); else g.phase = "over";
      return bump();
    }
    case "more": {     // one more lap after the end
      if (!host) fail("hostOnly");
      if (!g || g.phase !== "over") fail("stale");
      g.k += 1;
      const next = nextActive(room, g);
      if (!next) fail("stale");
      beginRound(room, g, next);
      return bump();
    }
    case "end": {
      if (!host) fail("hostOnly");
      if (!g || g.phase === "over") fail("stale");
      if (g.phase === "play") finishRound(room, g);
      g.phase = "over";
      return bump();
    }
    case "lobby": {
      if (!host) fail("hostOnly");
      room.game = null;
      return bump();
    }
    case "rename": {
      const nm = cleanText(a.name, MAX_NAME);
      if (!nm) fail("nameRequired");
      p.name = nm;
      return bump();
    }
    default: fail("badRequest");
  }
}

/* ---------- what one player may see ---------- */
function view(room, pid, now) {
  const p = room.players[pid];
  const g = room.game;
  const ids = seated(room);
  const out = {
    code: room.code, version: room.version, serverNow: now,
    you: { id: pid, name: p.name, host: room.hostId === pid },
    settings: { ...room.settings },
    players: ids.map(id => {
      const x = room.players[id];
      return { id, name: x.name, online: !!x.online, host: id === room.hostId };
    }),
    min: MIN_PLAYERS, max: MAX_PLAYERS,
    autoTurns: turnsPerPlayer({ settings: { turns: "auto" } }, ids.length),
    game: null,
  };
  if (!g) return out;
  const gv = {
    round: g.round, total: roundsTotal(room, g), phase: g.phase, activeId: g.activeId, key: g.key,
    next: g.phase === "reveal" ? nextActive(room, g) : null,
    history: g.history.map(h => ({ ...h })),
  };
  if (g.phase === "play") {
    gv.participants = g.participants.slice();
    gv.opened = g.participants.filter(id => g.opened[id]);
    if (pid === g.activeId) { gv.role = "active"; gv.word = g.word; }
    else if (!g.participants.includes(pid)) gv.role = "waiting";            // joined during this round
    else if (pid === g.conspiratorId) gv.role = "conspirator";             // the blank notebook: no word, ever
    else { gv.role = "detective"; gv.word = g.word; }
    gv.opened_me = !!g.opened[pid];
  } else {
    gv.role = pid === g.activeId ? "active" : "other";
  }
  if (g.phase === "reveal") { gv.word = g.word; gv.conspiratorId = g.conspiratorId; }
  out.game = gv;
  return out;
}

function onLoad(room) {
  for (const x of Object.values(room.players)) x.online = false;
}

const RULES = { has, MIN_PLAYERS, MAX_PLAYERS, MAX_NAME, MAX_WORD, GameError, cleanText, createRoom, addPlayer, act, view, onLoad, nextActive, roundsTotal };
if (typeof module !== "undefined" && module.exports) module.exports = RULES;
else window.DCORules = RULES;
})();
