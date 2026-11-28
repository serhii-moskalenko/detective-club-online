"use strict";
// Rules and privacy, without a network: many simulated games with random players and random actions.
const game = require("../server/game");
let checks = 0, fails = 0;
const ok = (c, m) => { checks++; if (!c) { fails++; console.log("FAIL " + m); } };
const seeded = seed => () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
const tryAct = (room, pid, a, t, rng) => { try { game.act(room, pid, a, t, rng); return true; } catch (e) { if (!(e instanceof game.GameError)) throw e; return e.code; } };
const NAMES = ["Оля", "Петро", "Марта", "Андрій", "Ірина", "Богдан", "Софія", "Тарас", "Леся"];

function setup(n, rng, t = 1000) {
  const room = game.createRoom("1234", "p0", NAMES[0], t);
  for (let i = 1; i < n; i++) game.addPlayer(room, "p" + i, NAMES[i], t);
  return room;
}
const json = v => JSON.stringify(v);

/* 1. a full game by the rules, for every player count */
for (let n = 4; n <= 8; n++) {
  const rng = seeded(n * 77);
  const room = setup(n, rng);
  ok(tryAct(room, "p1", { type: "start" }, 2, rng) === "hostOnly", "only the host starts");
  ok(tryAct(room, "p0", { type: "start" }, 2, rng) === true, `start with ${n}`);
  const g = room.game;
  const k = n >= 6 ? 1 : 2;
  ok(g.k === k && game.roundsTotal(room, g) === n * k, `${n} players: ${n * k} rounds (each active ${k}x)`);
  const actives = [];
  let t = 10;
  while (g.phase !== "over") {
    const a = g.activeId;
    actives.push(a);
    const other = room.order.find(id => id !== a);
    ok(tryAct(room, other, { type: "word", word: "x" }, t, rng) === "activeOnly", "only the active player types the word");
    ok(tryAct(room, a, { type: "word", word: "   " }, t, rng) === "wordRequired", "empty word refused");
    const word = "Таємниця" + g.round;
    ok(tryAct(room, a, { type: "word", word }, t++, rng) === true, "word dealt");
    ok(g.phase === "play" && g.participants.length === n - 1 && !g.participants.includes(a), "everyone but the active player gets a card");
    ok(g.participants.includes(g.conspiratorId) && g.conspiratorId !== a, "conspirator is one of the others");
    // what each phone receives
    for (const id of room.order) {
      const v = game.view(room, id, t), s = json(v);
      if (id === g.conspiratorId) {
        ok(v.game.role === "conspirator" && !s.includes(word), "conspirator never receives the word");
      } else {
        ok(s.includes(word), "detective/active sees the word");
        ok(v.game.role === (id === a ? "active" : "detective"), "role");
      }
      ok(!("conspiratorId" in v.game) && !s.includes('"conspirator"') || id === g.conspiratorId, "nobody else learns who the conspirator is");
    }
    ok(tryAct(room, other, { type: "reveal" }, t, rng) === (other === room.hostId ? true : "activeOrHost") || other === room.hostId, "reveal: active or host only");
    if (g.phase === "play") ok(tryAct(room, a, { type: "reveal" }, t++, rng) === true, "reveal");
    const rv = game.view(room, room.order.find(id => id !== g.conspiratorId), t);
    ok(rv.game.conspiratorId === g.conspiratorId && rv.game.word === word, "after the reveal everyone sees word and conspirator");
    ok(tryAct(room, a, { type: "next" }, t++, rng) === true, "next round");
    if (actives.length > 100) break;
  }
  ok(actives.length === n * k, `${n} players: game over after ${n * k} rounds (${actives.length})`);
  // clockwise: each next active is the next seat
  const seats = room.order;
  ok(actives.every((id, i) => i === 0 || seats.indexOf(id) === (seats.indexOf(actives[i - 1]) + 1) % n), `${n} players: active player passes to the left`);
  ok(seats.every(id => actives.filter(x => x === id).length === k), `${n} players: everyone active ${k}x`);
  ok(g.history.length === n * k && g.history.every(h => h.word && h.conspiratorName), "history kept with names");
}

/* 2. the conspirator is random and fair among the others */
{
  const rng = seeded(5), counts = {};
  const room = setup(5, rng);
  game.act(room, "p0", { type: "start" }, 1, rng);
  const g = room.game;
  for (let i = 0; i < 5000; i++) {
    game.act(room, g.activeId, { type: "word", word: "w" }, i, rng);
    counts[g.conspiratorId] = (counts[g.conspiratorId] || 0) + 1;
    game.act(room, g.activeId, { type: "reveal" }, i, rng);
    game.act(room, g.activeId, { type: "next" }, i, rng);
    if (g.phase === "over") game.act(room, "p0", { type: "more" }, i, rng);
  }
  const vals = Object.values(counts);
  ok(vals.length === 5 && Math.min(...vals) > 880 && Math.max(...vals) < 1120, "conspirator evenly random " + json(counts));
}

/* 3. settings, seating, too few players, max players */
{
  const rng = seeded(9);
  const room = setup(3, rng);
  ok(tryAct(room, "p0", { type: "start" }, 2, rng) === "tooFewPlayers", "3 players: cannot start");
  game.addPlayer(room, "p3", "Андрій", 3);
  ok(tryAct(room, "p1", { type: "move", id: "p1", dir: -1 }, 3, rng) === "hostOnly", "only the host reorders seats");
  game.act(room, "p0", { type: "move", id: "p3", dir: -1 }, 3, rng);
  ok(json(room.order) === json(["p0", "p1", "p3", "p2"]), "seat moved up");
  game.act(room, "p0", { type: "settings", turns: "1" }, 3, rng);
  for (let i = 4; i < 8; i++) game.addPlayer(room, "p" + i, NAMES[i], 4);
  let full = false; try { game.addPlayer(room, "p9", "Леся", 5); } catch (e) { full = e.code === "roomFull"; }
  ok(full, "9th player refused");
  game.act(room, "p0", { type: "start" }, 5, rng);
  ok(game.roundsTotal(room, room.game) === 8, "host setting: once each");
}

/* 4. leaving and joining mid-game, skips, redeal, end, more, lobby */
{
  const rng = seeded(21);
  const room = setup(5, rng);
  game.act(room, "p0", { type: "start" }, 1, rng);
  const g = room.game;
  game.act(room, g.activeId, { type: "word", word: "кіт" }, 2, rng);
  // a player joins mid-round: no card this round, but takes turns later
  game.addPlayer(room, "p5", "Софія", 3);
  const lv = game.view(room, "p5", 3);
  ok(lv.game.role === "waiting" && !json(lv).includes("кіт"), "late joiner gets no card and no word this round");
  ok(game.roundsTotal(room, g) === 12, "late joiner adds their turns (5x2 + 2)");
  // the conspirator leaves: the round is dealt again
  const cons = g.conspiratorId;
  game.act(room, "p0", { type: "kick", id: cons === "p0" ? g.participants.find(x => x !== "p0") : cons }, 4, rng);
  if (cons !== "p0") ok(g.phase === "word" && g.word === null && g.conspiratorId === null, "conspirator removed: round dealt again");
  // the active player leaves: the turn passes on
  const a = g.activeId, left = room.order[(room.order.indexOf(a) + 1) % room.order.length];
  if (a !== "p0") { game.act(room, "p0", { type: "kick", id: a }, 5, rng); ok(g.activeId === left && g.phase === "word", "active removed: left neighbour takes over"); }
  // host skips an absent active player (not counted)
  const before = g.activeId;
  if (before !== "p0") {
    const r = g.round;
    game.act(room, "p0", { type: "skip" }, 6, rng);
    ok(g.activeId !== before && g.round === r && g.turns[before] === 0 || g.turns[before] < 2, "skip passes on and is not counted");
  }
  // a changed word keeps the active player AND the conspirator: a new conspirator could be a detective who saw the old word
  const act2 = g.activeId;
  game.act(room, act2, { type: "word", word: "тикс" }, 7, rng);
  const keptCons = g.conspiratorId, oldKey = g.key;
  game.act(room, act2, { type: "redeal" }, 7, rng);
  ok(g.activeId === act2 && g.phase === "word" && !json(game.view(room, room.order.find(x => x !== act2), 7)).includes("тикс"), "redeal: word gone from every view");
  game.act(room, act2, { type: "word", word: "тиск" }, 8, rng);
  ok(g.conspiratorId === keptCons && g.key !== oldKey, "redeal: same conspirator, cards close (new key)");
  game.act(room, "p0", { type: "end" }, 9, rng);
  ok(g.phase === "over" && g.history.at(-1).word === "тиск", "host ends: the round in play is revealed into history");
  game.act(room, "p0", { type: "more" }, 10, rng);
  ok(g.phase === "word" && g.k === 3, "one more lap");
  // the host quits: the role passes on
  game.act(room, "p0", { type: "quit" }, 11, rng);
  ok(room.hostId && room.hostId !== "p0" && !room.players.p0, "host quits: host role passes on");
  game.act(room, room.hostId, { type: "lobby" }, 12, rng);
  ok(room.game === null, "back to lobby");
}

/* 4b. ids from the request are only own properties; text is cut by characters */
{
  const rng = seeded(3);
  const room = setup(4, rng);
  for (const id of ["__proto__", "constructor", "toString", 5, null])
    ok(tryAct(room, "p0", { type: "kick", id }, 1, rng) === "stale" && tryAct(room, "p0", { type: "move", id, dir: 1 }, 1, rng) === "stale", "kick/move with id " + String(id) + " refused");
  ok(tryAct(room, "__proto__", { type: "start" }, 1, rng) === "notInRoom", "unknown actor refused");
  ok(room.order.length === 4 && Object.keys(room.players).length === 4, "nobody removed by forged ids");
  const t = game.cleanText("😀".repeat(50), 40);
  ok(Array.from(t).length === 40 && !/[\uD800-\uDBFF](?![\uDC00-\uDFFF])/.test(t), "emoji never split when cutting");
}

/* 5. random chaos: no crash, invariants hold */
for (let s = 1; s <= 600; s++) {
  const rng = seeded(s * 13 + 1);
  const n = 4 + Math.floor(rng() * 5);
  const room = setup(n, rng);
  game.act(room, "p0", { type: "start" }, 1, rng);
  let extra = n;
  for (let step = 0; step < 120; step++) {
    const ids = room.order;
    if (!ids.length) break;
    const pid = ids[Math.floor(rng() * ids.length)];
    const types = ["word", "word", "reveal", "next", "redeal", "opened", "skip", "kick", "end", "more", "start", "join", "move"];
    const type = types[Math.floor(rng() * types.length)];
    const g = room.game;
    if (type === "join") { try { game.addPlayer(room, "x" + extra, "Гість" + extra, step); extra++; } catch (e) {} continue; }
    const a = { type, word: "Слово" + step, key: g && g.key, id: ids[Math.floor(rng() * ids.length)], dir: rng() < 0.5 ? -1 : 1 };
    tryAct(room, rng() < 0.5 && g && room.players[g.activeId] ? g.activeId : pid, a, step, rng);
    const G = room.game;
    if (!G) continue;
    if (G.phase !== "over") ok(!!room.players[G.activeId], `seed ${s}: active player is seated`);
    if (G.phase === "play") {
      ok(G.participants.includes(G.conspiratorId) && !G.participants.includes(G.activeId), `seed ${s}: deal consistent`);
      for (const id of room.order) {
        const v = game.view(room, id, step);
        if (id === G.conspiratorId) ok(!json(v.game).includes(G.word), `seed ${s}: conspirator never sees the word`);
        ok(!("conspiratorId" in v.game), `seed ${s}: conspirator hidden during play`);
      }
    }
    ok(room.order.every(id => room.players[id]) && Object.keys(room.players).length === room.order.length, `seed ${s}: seats consistent`);
  }
}

console.log(`${checks - fails}/${checks} checks passed`);
process.exit(fails ? 1 : 0);
