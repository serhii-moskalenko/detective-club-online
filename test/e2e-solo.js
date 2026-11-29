"use strict";
// One phone passed around the table, in Chromium (320 px) and WebKit (Safari engine):
// setup with 5 names, a whole game to the end, a reload while the phone goes round, a changed word, English.
// No server needed for the game itself; the page is served by the real server (or E2E_BASE).
const { chromium, webkit } = require(process.env.PW_CORE || "playwright-core");
const { spawn } = require("child_process");
const path = require("path"), fs = require("fs"), os = require("os");
const PORT = 19000 + Math.floor(Math.random() * 1000), base = process.env.E2E_BASE || "http://127.0.0.1:" + PORT;
const DATA = fs.mkdtempSync(path.join(os.tmpdir(), "dco-solo-"));
const SHOTS = process.env.SHOTS ? path.resolve(process.env.SHOTS) : null;
let fails = 0; const ok = (c, m) => { console.log((c ? "ok   " : "FAIL ") + m); if (!c) fails++; };
const NAMES = ["Оля", "Петро", "Марта", "Андрій", "Ірина"];

async function play(engine, label, width) {
  const ctx = await engine.newContext({ viewport: { width, height: 740 }, hasTouch: true, colorScheme: label === "webkit" ? "dark" : "light" });
  const P = await ctx.newPage(); const errs = [];
  P.on("pageerror", e => errs.push(e.message));
  P.on("dialog", d => d.accept());
  const txt = () => P.evaluate(() => document.getElementById("root").textContent);
  const html = () => P.evaluate(() => document.getElementById("root").innerHTML);
  const noH = async what => { if (!(await P.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth))) ok(false, `${label}: horizontal scroll (${what})`); };
  const shot = async n => { if (SHOTS) await P.screenshot({ path: path.join(SHOTS, `solo-${label}-${n}.png`), fullPage: true }); };
  const gateName = async () => (await P.textContent(".gname")).trim();

  await P.goto(base + "/");
  await P.click('[data-act="mode"][data-v="solo"]');
  ok((await txt()).includes("Гравці за столом"), `${label}: setup screen`);
  ok((await txt()).includes("4/8"), `${label}: 4 empty rows count as 4 players`);
  await P.click('[data-act="sAdd"]');
  ok((await txt()).includes("5/8"), `${label}: an added row counts at once`);
  await P.fill("#sname0", "Оля"); await P.fill("#sname1", "оля");
  await P.click('[data-act="sStart"]');
  ok(await P.locator(".gate").count() === 0, `${label}: repeated names refused`);
  for (let i = 0; i < 5; i++) await P.fill("#sname" + i, NAMES[i]);
  await P.click('[data-act="sMove"][data-i="4"][data-dir="-1"]');     // Ірина up: Оля Петро Марта Ірина Андрій
  const order = await P.$$eval(".names input", els => els.map(e => e.value));
  ok(order.join(",") === "Оля,Петро,Марта,Ірина,Андрій", `${label}: names reordered`);
  await noH("setup"); await shot("1-setup");
  await P.click('[data-act="sStart"]');
  ok(await P.waitForSelector(".gate", { timeout: 5000 }).then(() => true, () => false), `${label}: game starts at a pass-the-phone screen`);
  ok((await txt()).includes("Раунд 1 із 10"), `${label}: 10 rounds for 5 players`);

  let prev = null, rounds = 0, lastWordCons = null;
  for (;;) {
    if (!(await txt()).includes(`Раунд ${rounds + 1} із 10`)) break;
    rounds++;
    const active = await gateName();
    if (prev) ok(order[(order.indexOf(prev) + 1) % 5] === active, `${label}: round ${rounds}: active passes to the left (${prev} → ${active})`);
    prev = active;
    if (rounds === 1) { await shot("2-gate-active"); ok(!(await html()).includes("Ліхтар"), `${label}: gate shows no word`); }
    await P.click('[data-act="soloOpen"]');
    const word = "Ліхтар" + rounds;
    await P.fill("#wordInput", word);
    await P.click('#wordForm button[type="submit"]');
    // the phone goes round, clockwise from the active player's left
    const expect = order.slice(order.indexOf(active) + 1).concat(order.slice(0, order.indexOf(active)));
    let cons = [], seenBy = [];
    for (let k = 0; k < 4; k++) {
      await P.waitForSelector(".gate");
      const who = await gateName();
      seenBy.push(who);
      ok(!(await html()).includes(word), `${label}: round ${rounds}: gate for ${who} hides the word`);
      if (rounds === 2 && k === 1) {
        // reload while the phone goes round: back at the same player's gate, card closed
        await P.reload();
        await P.waitForSelector(".gate", { timeout: 5000 });
        ok((await gateName()) === who && !(await html()).includes(word), `${label}: reload resumes at ${who}'s gate with the card closed`);
      }
      await P.click('[data-act="soloOpen"]');
      const face = await P.textContent(".secret");
      if (face.includes("Ви — змовник")) { cons.push(who); ok(!(await html()).includes(word), `${label}: conspirator's card has no word`); if (rounds === 1) await shot("4-card-conspirator"); }
      else { ok(face.includes(word), `${label}: ${who} sees the word`); if (rounds === 1 && k === 0) await shot("3-card"); }
      await P.click('[data-act="soloHide"]');
    }
    ok(seenBy.join(",") === expect.join(","), `${label}: round ${rounds}: order ${seenBy.join(" → ")}`);
    ok(cons.length === 1, `${label}: round ${rounds}: exactly one conspirator (${cons[0]})`);
    ok((await txt()).includes("Усі подивилися свої картки"), `${label}: round ${rounds}: table screen`);
    if (rounds === 1) { await noH("table"); await shot("5-table"); }

    if (rounds === 3) {
      // the active player changes the word: the same conspirator, everyone looks again
      await P.click('[data-act="menu"]');
      await P.click('[data-act="sRedeal"]');
      await P.waitForSelector(".gate");
      ok((await gateName()) === active, `${label}: changed word: phone back to the active player`);
      await P.click('[data-act="soloOpen"]');
      ok((await P.inputValue("#wordInput")) === word, `${label}: old word prefilled for a typo fix`);
      await P.fill("#wordInput", word + "x");
      await P.click('#wordForm button[type="submit"]');
      let cons2 = null;
      for (let k = 0; k < 4; k++) {
        await P.waitForSelector(".gate");
        const who = await gateName();
        await P.click('[data-act="soloOpen"]');
        if ((await P.textContent(".secret")).includes("Ви — змовник")) cons2 = who;
        await P.click('[data-act="soloHide"]');
      }
      ok(cons2 === cons[0], `${label}: changed word keeps the conspirator (${cons2})`);
      cons = [cons2];
    }
    if (rounds === 4) {
      await P.click('[data-act="menu"]'); await P.click('.sheet [data-act="lang"][data-v="en"]'); await P.click('.sheet .btn[data-act="closeMenu"]');
      ok((await txt()).includes("Round 4 of 10") && (await txt()).includes("Everyone has seen"), `${label}: English mid-game`);
      await P.click('[data-act="menu"]'); await P.click('.sheet [data-act="lang"][data-v="uk"]'); await P.click('.sheet .btn[data-act="closeMenu"]');
    }
    await P.click('[data-act="sReveal"]');
    const t = await txt();
    ok(t.includes(cons[0]) && t.includes(rounds === 3 ? word + "x" : word) && t.includes("Змовник"), `${label}: round ${rounds}: reveal shows conspirator and word`);
    if (rounds === 1) await shot("6-reveal");
    if (rounds === 5) {
      // back to the main menu and continue: the game is kept
      await P.click('[data-act="menu"]'); await P.click('.sheet [data-act="modes"]');
      ok((await txt()).includes("Продовжити гру на одному телефоні"), `${label}: main menu offers to continue`);
      await P.click('[data-act="sContinue"]');
      ok((await txt()).includes("Змовник"), `${label}: continued where it was`);
    }
    await P.click('[data-act="sNext"]');
    if (rounds > 12) break;
  }
  ok(rounds === 10, `${label}: whole game: ${rounds} rounds`);
  ok((await txt()).includes("Гру завершено") && (await P.$$(".histlist li")).length === 10, `${label}: game over with 10 rounds in the history`);
  await noH("over"); await shot("7-over");
  await P.click('[data-act="sAgain"]');
  ok((await txt()).includes("Раунд 1 із 10"), `${label}: new game with the same players`);
  ok(errs.length === 0, `${label}: no page errors` + (errs.length ? " — " + errs.join("; ") : ""));
  await ctx.close();
}

// the case from a real phone: 4 default rows left empty, one row added, only the first name typed
async function defaults(engine, label) {
  const ctx = await engine.newContext({ viewport: { width: 390, height: 740 }, hasTouch: true });
  const P = await ctx.newPage();
  await P.goto(base + "/");
  await P.click('[data-act="mode"][data-v="solo"]');
  await P.click('[data-act="sAdd"]');
  await P.fill("#sname0", "1");
  const t0 = await P.evaluate(() => document.getElementById("root").textContent);
  ok(t0.includes("5/8") && t0.includes("Раунд") === false, `${label}: 1 typed + 4 empty rows shows 5/8`);
  await P.click('[data-act="sStart"]');
  ok(await P.waitForSelector(".gate", { timeout: 5000 }).then(() => true, () => false), `${label}: starts with empty rows`);
  const t = await P.evaluate(() => document.getElementById("root").textContent);
  ok(t.includes("Раунд 1 із 10"), `${label}: 5 players → 10 rounds`);
  const names = await P.evaluate(() => JSON.parse(localStorage.getItem("dco:solo")).order.length);
  ok(names === 5, `${label}: 5 seats in the game`);
  const all = await P.evaluate(() => { const r = JSON.parse(localStorage.getItem("dco:solo")); return r.order.map(id => r.players[id].name).join(","); });
  ok(all === "1,Гравець 2,Гравець 3,Гравець 4,Гравець 5", `${label}: empty rows play under their numbers (${all})`);
  await ctx.close();
}

(async () => {
  let srv = null;
  if (!process.env.E2E_BASE) {
    srv = spawn(process.execPath, [path.join(__dirname, "..", "server", "server.js")], { env: { ...process.env, PORT, HOST: "127.0.0.1", DATA_DIR: DATA } });
    await new Promise(r => srv.stdout.on("data", d => String(d).includes("localhost") && r()));
  }
  const cr = await chromium.launch({ executablePath: process.env.PW_CHROME || undefined });
  await defaults(cr, "chromium");
  await play(cr, "chromium", 320);
  const wk = await webkit.launch().catch(() => null);
  if (wk) { await defaults(wk, "webkit"); await play(wk, "webkit", 390); await wk.close(); } else ok(false, "WebKit available");
  await cr.close();
  if (srv) srv.kill();
  fs.rmSync(DATA, { recursive: true, force: true });
  console.log(fails ? `${fails} FAILED` : "all ok");
  process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
