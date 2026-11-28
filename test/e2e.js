"use strict";
// Five phones in real browsers (Chromium + WebKit): host creates, four join by link, a whole game is played
// to the end, with a page reload and a network drop in the middle.
// Needs playwright-core with Chromium and WebKit; PW_CORE points at it.
const { chromium, webkit } = require(process.env.PW_CORE || "playwright-core");
const { spawn } = require("child_process");
const path = require("path"), fs = require("fs"), os = require("os");
const PORT = 19000 + Math.floor(Math.random() * 1000), base = process.env.E2E_BASE || "http://127.0.0.1:" + PORT;
const DATA = fs.mkdtempSync(path.join(os.tmpdir(), "dco-e2e-"));
const SHOTS = process.env.SHOTS ? path.resolve(process.env.SHOTS) : null;
let fails = 0; const ok = (c, m) => { console.log((c ? "ok   " : "FAIL ") + m); if (!c) fails++; };
(async () => {
  let srv = null;
  if (!process.env.E2E_BASE) {
    srv = spawn(process.execPath, [path.join(__dirname, "..", "server", "server.js")], { env: { ...process.env, PORT, HOST: "127.0.0.1", DATA_DIR: DATA } });
    await new Promise(r => srv.stdout.on("data", d => String(d).includes("localhost") && r()));
  }
  const cr = await chromium.launch({ executablePath: process.env.PW_CHROME || undefined }), wk = await webkit.launch().catch(e => { console.log("     webkit: " + e.message.split("\n")[0]); return null; });
  ok(!!wk, "WebKit available (Safari engine)");
  const NAMES = ["Оля", "Петро", "Марта", "Андрій", "Ірина"];
  const phones = [];
  for (let i = 0; i < 5; i++) {
    const engine = (i === 2 || i === 4) && wk ? wk : cr;
    const ctx = await engine.newContext({ viewport: { width: i === 1 ? 320 : i === 2 ? 390 : 375, height: 740 }, colorScheme: i % 2 ? "dark" : "light", hasTouch: true, isMobile: engine === cr });
    const page = await ctx.newPage(); const errs = [];
    page.on("pageerror", e => errs.push(e.message));
    page.on("dialog", d => d.accept());
    phones.push({ page, ctx, errs, name: NAMES[i], engine: engine === wk ? "webkit" : "chromium" });
  }
  const P = phones.map(p => p.page);
  const [A] = P;
  const txt = p => p.evaluate(() => document.getElementById("root").textContent);
  const html = p => p.evaluate(() => document.documentElement.outerHTML);
  const wait = (p, s, timeout = 8000) => p.waitForFunction(s => document.getElementById("root").textContent.includes(s), s, { timeout }).then(() => true, () => false);
  const noH = async label => { for (const [i, p] of P.entries()) { const w = await p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth); if (!w) ok(false, `horizontal scroll on phone ${i + 1} (${label})`); } };
  const shot = async (p, n) => { if (SHOTS) await p.screenshot({ path: path.join(SHOTS, n + ".png"), fullPage: true }); };

  await A.goto(base + "/");
  ok((await txt(A)).includes("Детективний клуб") && (await txt(A)).includes("На одному телефоні") && (await txt(A)).includes("Кожен зі свого телефона"), "mode menu in Ukrainian with two modes");
  await A.click('[data-act="lang"][data-v="en"]');
  ok((await txt(A)).includes("On one phone"), "switches to English");
  await A.click('[data-act="lang"][data-v="uk"]');
  await shot(A, "00-modes");
  await A.click('[data-act="mode"][data-v="online"]');
  ok((await txt(A)).includes("Створити гру"), "multiplayer home");
  await shot(A, "01-home");
  await A.fill("#nameInput", "Оля");
  await A.click('[data-act="create"]');
  ok(await wait(A, "Гравці за столом"), "host is in the lobby");
  const code = (await A.textContent(".code")).trim();
  const link = await A.getAttribute("[data-link]", "data-link");
  ok(/^\d{4}$/.test(code) && link.includes("?room=" + code), "4-digit code and share link " + code);
  await A.waitForSelector("#qr img, #qr canvas", { timeout: 5000, state: "attached" }).then(() => ok(true, "QR code drawn"), () => ok(false, "QR code drawn"));
  for (const ph of phones.slice(1)) {
    await ph.page.goto(link);
    ok((await txt(ph.page)).includes("Гра " + code), `${ph.name} (${ph.engine}) sees the invitation`);
    await ph.page.fill("#nameInput", ph.name);
    await ph.page.click('[data-act="join"]');
  }
  ok(await wait(A, "Ірина"), "host sees everyone live");
  await A.waitForFunction(() => document.querySelectorAll(".seats li").length === 5);
  // seat order: move Ірина up one place (between Андрій and Марта)
  await A.click('.seats li:nth-child(5) [data-dir="-1"]');
  await P[1].waitForFunction(() => document.querySelector(".seats li:nth-child(4) .n")?.textContent === "Ірина", null, { timeout: 5000 }).then(() => ok(true, "seat order syncs to other phones"), () => ok(false, "seat order syncs"));
  ok(await P[3].locator('[data-act="start"]').count() === 0 && (await txt(P[3])).includes("Чекаємо, поки ведучий"), "only the host has the start button");
  await noH("lobby");
  await shot(A, "02-lobby-host"); await shot(P[1], "03-lobby-320-dark");
  await A.waitForFunction(() => document.querySelector(".seats li:nth-child(4) .n")?.textContent === "Ірина", null, { timeout: 5000 });
  const order = await A.$$eval(".seats li .n", els => els.map(e => e.textContent));
  await A.click('[data-act="start"]');

  const byName = n => phones.find(p => p.name === n);
  const activeName = async () => { await A.waitForSelector(".roundbar .act b"); return (await A.textContent(".roundbar .act b")).trim(); };
  let prevActive = null, rounds = 0, conspirators = {};
  for (;;) {
    const ok1 = await wait(A, "Раунд " + (rounds + 1) + " із 10", 8000);
    if (!ok1) break;
    rounds++;
    const an = await activeName();
    const act = byName(an);
    if (prevActive) ok(order[(order.indexOf(prevActive) + 1) % 5] === an, `round ${rounds}: active passes to the left (${prevActive} → ${an})`);
    prevActive = an;
    await act.page.waitForSelector("#wordInput", { timeout: 8000 });
    const word = "Ліхтар" + rounds;
    if (rounds === 1) {
      await shot(act.page, "04-active-word"); await shot(phones.find(p => p !== act).page, "05-waiting");
      ok(!(await txt(phones.find(p => p !== act).page)).includes(word), "nobody sees the word before it is dealt");
    }
    await act.page.fill("#wordInput", word);
    await act.page.click('#wordForm button[type="submit"]');
    const others = phones.filter(p => p !== act);
    let consCount = 0, consName = null;
    for (const ph of others) {
      await ph.page.waitForSelector('[data-act="card"]', { timeout: 8000 });
      ok(!(await ph.page.textContent(".secret")).includes(word), `round ${rounds}: ${ph.name}'s card is closed at first`);
      await ph.page.click('[data-act="card"]');
      const face = await ph.page.textContent(".secret");
      if (face.includes("Ви — змовник")) {
        consCount++; consName = ph.name;
        ok(!(await html(ph.page)).includes(word), `round ${rounds}: the word is nowhere in the conspirator's page`);
        if (rounds === 1) await shot(ph.page, "07-card-conspirator");
      } else {
        ok(face.includes(word), `round ${rounds}: ${ph.name} sees the word`);
        if (rounds === 1 && !conspirators.detShot) { await shot(ph.page, "06-card-detective"); conspirators.detShot = 1; }
      }
    }
    ok(consCount === 1, `round ${rounds}: exactly one conspirator (${consName})`);
    conspirators[consName] = (conspirators[consName] || 0) + 1;
    ok(await wait(act.page, "Подивилися картку: 4 з 4"), `round ${rounds}: active sees that all 4 looked`);
    if (rounds === 1) { await noH("cards open"); await shot(act.page, "08-active-play"); }

    if (rounds === 2) {
      // a detective reloads the page mid-round, another loses the network for a while: both come back in place
      const cand = others.filter(p => p.name !== consName).sort((x, y) => (y.engine === "webkit") - (x.engine === "webkit"));   // Safari engine first
      const rel = cand[0], off = cand[1];
      await rel.page.reload();
      ok(await rel.page.waitForSelector('[data-act="card"]', { timeout: 8000 }).then(() => true, () => false), `reload: ${rel.name} is back with the card (${rel.engine})`);
      await rel.page.click('[data-act="card"]');
      ok((await rel.page.textContent(".secret")).includes(word), "reload: same word after reloading");
      await off.ctx.setOffline(true);
      await new Promise(r => setTimeout(r, 2500));
      await off.ctx.setOffline(false);
      await off.page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
      ok(await off.page.waitForFunction(() => document.querySelector(".gcode .dot") && !document.querySelector(".gcode .dot.lost") && !document.querySelector(".gcode .dot.off"), null, { timeout: 20000 }).then(() => true, () => false), `network drop: ${off.name} reconnected (${off.engine})`);
    }
    if (rounds === 3) {
      // English on one phone mid-game
      const en = others.find(p => p.name !== consName);
      await en.page.click('[data-act="menu"]');
      await en.page.click('.sheet [data-act="lang"][data-v="en"]');
      await en.page.click('.sheet .btn[data-act="closeMenu"]');
      ok((await txt(en.page)).includes("Round 3 of 10"), "English mid-game");
      await en.page.click('[data-act="menu"]'); await en.page.click('.sheet [data-act="lang"][data-v="uk"]'); await en.page.click('.sheet .btn[data-act="closeMenu"]');
    }
    await act.page.click('[data-act="reveal"]');
    for (const ph of phones) {
      const seen = await ph.page.waitForFunction(([w, c]) => { const t = document.getElementById("root").textContent; return t.includes(w) && t.includes(c) && t.includes("Змовник"); }, [word, consName], { timeout: 8000 }).then(() => true, () => false);
      if (!seen) ok(false, `round ${rounds}: ${ph.name} sees the reveal`);
    }
    ok(true, `round ${rounds}: everyone sees the word and the conspirator`);
    if (rounds === 1) { await shot(act.page, "09-reveal"); await noH("reveal"); }
    await act.page.click('[data-act="next"]');
    if (rounds > 12) break;
  }
  ok(rounds === 10, `whole game: ${rounds} rounds (5 players, twice each)`);
  ok(await wait(A, "Гру завершено"), "game over screen");
  ok((await A.$$(".histlist li")).length === 10, "history lists 10 rounds");
  await shot(A, "10-over"); await noH("over");
  console.log("     conspirators per player:", JSON.stringify(Object.fromEntries(Object.entries(conspirators).filter(([k]) => k !== "detShot"))));
  const errs = phones.flatMap(p => p.errs.map(e => `${p.name}: ${e}`));
  ok(errs.length === 0, "no page errors" + (errs.length ? " — " + errs.join("; ") : ""));
  await cr.close(); if (wk) await wk.close();
  if (srv) srv.kill();
  fs.rmSync(DATA, { recursive: true, force: true });
  console.log(fails ? `${fails} FAILED` : "all ok");
  process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
