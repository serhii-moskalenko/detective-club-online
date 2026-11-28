"use strict";
/* Detective Club Online — client. Renders whatever the server says this player may see. */
(function () {
  const qs = new URLSearchParams(location.search);
  const store = {
    get(k) { try { return localStorage.getItem("dco:" + k); } catch (e) { return null; } },
    set(k, v) { try { v == null ? localStorage.removeItem("dco:" + k) : localStorage.setItem("dco:" + k, v); } catch (e) {} },
  };
  const DEFAULT_SERVER = ((window.DCO && window.DCO.server) || "").replace(/\/+$/, "");
  const fromLink = (qs.get("s") || "").replace(/\/+$/, "");
  // a server from a link is used for this visit only and must be https (or plain http on a local network address)
  const okServer = u => /^https:\/\/[^\s/?#]+(\/[^\s?#]*)?$/.test(u) || /^http:\/\/(localhost|127\.0\.0\.1|10\.\d+\.\d+\.\d+|192\.168\.\d+\.\d+)(:\d+)?(\/[^\s?#]*)?$/.test(u);
  const SERVER = fromLink && okServer(fromLink) ? fromLink : DEFAULT_SERVER;
  const sameOrigin = !SERVER;
  const api = p => SERVER + p;

  /* ---------- language ---------- */
  const L = {
    uk: {
      title: "Детективний клуб", sub: "Компаньйон до настільної гри: слово й змовник — на телефоні кожного.",
      unofficial: "Неофіційний застосунок-компаньйон. Потрібна коробка гри Detective Club.",
      yourName: "Ваше ім’я", namePh: "Наприклад, Оля", code: "Код гри", codePh: "4 цифри", join: "Приєднатися", or: "або",
      create: "Створити гру", invited: "Вас запросили", gameN: "Гра {c}", server: "Сервер",
      copy: "Скопіювати посилання", copied: "Посилання скопійовано.", qr: "QR-код для входу",
      seating: "Гравці за столом", seatingHint: "Розставте гравців так, як ви сидите, за годинниковою стрілкою: хід переходить до сусіда ліворуч, тобто вниз списком.",
      you: "ви", host: "ведучий", up: "Вище", down: "Нижче", kick: "Прибрати {n}",
      turns: "Скільки разів кожен буде активним", auto: "За правилами", autoNote: "За правилами: {k} для {n} гравців (6–8 гравців — по разу, менше — по два).",
      start: "Почати гру", needMin: "Потрібно щонайменше {m} гравці.", tooMany: "Не більше {m} гравців.", waitHost: "Чекаємо, поки ведучий почне гру.",
      howTo: "Як грати із застосунком",
      rules: [
        "Кожен гравець має 6 карт доказів із коробки. Перший активний гравець обирається випадково.",
        "Активний вигадує слово, кладе першу карту горілиць у центр і вводить слово в застосунок.",
        "Застосунок таємно обирає змовника. Решта бачать слово на своїй прихованій картці, змовник бачить лише, що він змовник. Хто змовник, не знає ніхто, навіть активний.",
        "Карти: спершу кожен по колу від сусіда ліворуч кладе одну карту; потім активний кладе другу, і знову всі по колу.",
        "Обговорення: активний називає слово й пояснює свої карти, далі всі по колу. Потім голосування фішками: хто змовник?",
        "Активний натискає «Розкрити змовника». Хід переходить до сусіда ліворуч.",
      ],
      menu: "Меню", close: "Закрити", leave: "Вийти з гри", leaveQ: "Вийти з гри? Ваше місце звільниться.",
      endGame: "Завершити гру", endQ: "Завершити гру для всіх?", toLobby: "Повернути всіх у лобі", lobbyQ: "Повернути всіх у лобі? Поточна гра закінчиться.",
      skip: "Пропустити хід {n}", skipQ: "Пропустити хід гравця {n}? Хід перейде до наступного й не зарахується.",
      lost: "Зв’язок перервався. Відновлюємо…", round: "Раунд {r} із {t}", active: "Активний",
      youActive: "Ви — активний гравець", writeWord: "Вигадайте слово, яке ви опишете двома картами з руки. Першу карту покладіть горілиць у центр столу.",
      wordPh: "Ваше слово", dealBtn: "Роздати слово", waitWord: "{n} вигадує слово…", waitWordHint: "Коли слово буде готове, на вашому телефоні з’явиться прихована картка.",
      yourCard: "Ваша картка", tapOpen: "Торкніться, щоб відкрити", tapClose: "Торкніться, щоб закрити",
      word: "Слово", yourWord: "Ваше слово", conspirator: "Змовник",
      consHint: "Ви — змовник. Слова ви не знаєте: кладіть карти так, ніби знаєте його.",
      detHint: "Ви — детектив. Не показуйте екран сусідам і шукайте змовника.", activeHint: "Тільки ви та детективи знаєте це слово. Хто змовник, не знає ніхто.",
      order: "Порядок ходу", first: "Карта 1", second: "Карта 2", firstLine: "по колу: {list}", secondLine: "{a}, потім по колу: {list}",
      thenDiscuss: "Далі обговорення й голосування фішками.", opened: "Подивилися картку: {x} з {y}",
      reveal: "Розкрити змовника", revealQ: "Розкрити змовника? Спершу проголосуйте фішками.", redeal: "Переписати слово",
      redealQ: "Ввести інше слово? Змовник лишиться той самий, картки закриються.", waitReveal: "Після голосування {n} розкриє змовника.",
      midRound: "Ви приєдналися посеред раунду. Картку отримаєте в наступному.",
      wasCons: "Змовник", wasWord: "Слово", nextRound: "Наступний раунд", nextActive: "Далі активний: {n}", results: "До підсумків",
      waitNext: "Наступний раунд почне {n} або ведучий.",
      over: "Гру завершено", overSub: "Кожен побув активним. Переможця визначте за жетонами з коробки.",
      history: "Раунди", noRounds: "Жодного розкритого раунду.", oneMore: "Ще одне коло", newGame: "Нова гра (у лобі)",
      waitHostEnd: "Ведучий може почати ще одне коло або нову гру.",
      newRound: "Нова картка! Відкрийте її.",
      err: {
        nameRequired: "Введіть своє ім’я.", roomFull: "У грі вже 8 гравців.", tooFewPlayers: "Замало гравців: потрібно щонайменше 4.",
        notInRoom: "Вас немає в цій грі.", hostOnly: "Це може зробити лише ведучий.", stale: "Цей крок уже неактуальний.",
        badRequest: "Некоректний запит.", activeOnly: "Слово вводить активний гравець.", wordRequired: "Введіть слово.",
        activeOrHost: "Це може зробити активний гравець або ведучий.", serverFull: "Сервер переповнений, спробуйте пізніше.",
        tooMany: "Забагато спроб. Зачекайте кілька хвилин.", noRoom: "Гру з таким кодом не знайдено.", notFound: "Не знайдено.",
        serverError: "Помилка сервера. Спробуйте ще раз.", net: "Немає зв’язку із сервером. Перевірте інтернет.", odd: "Сервер відповів незрозуміло.",
        codeRequired: "Введіть код гри з 4 цифр.", kicked: "Ведучий прибрав вас із цієї гри.", gone: "Цієї гри вже немає на сервері.", out: "Вас більше немає в цій грі.",
      },
    },
    en: {
      title: "Detective Club", sub: "A companion for the board game: the word and the conspirator on everyone’s phone.",
      unofficial: "Unofficial companion app. You need a copy of the Detective Club board game.",
      yourName: "Your name", namePh: "e.g. Olia", code: "Game code", codePh: "4 digits", join: "Join", or: "or",
      create: "Create a game", invited: "You are invited", gameN: "Game {c}", server: "Server",
      copy: "Copy link", copied: "Link copied.", qr: "QR code to join",
      seating: "Players at the table", seatingHint: "Order the players as you sit, clockwise: the turn passes to the left neighbour, i.e. down the list.",
      you: "you", host: "host", up: "Up", down: "Down", kick: "Remove {n}",
      turns: "Times each player is active", auto: "By the rules", autoNote: "By the rules: {k} for {n} players (6–8 players once each, fewer twice).",
      start: "Start the game", needMin: "At least {m} players needed.", tooMany: "No more than {m} players.", waitHost: "Waiting for the host to start.",
      howTo: "How to play with the app",
      rules: [
        "Everyone holds 6 evidence cards from the box. The first active player is chosen at random.",
        "The active player thinks of a word, plays the first card face up in the middle and types the word into the app.",
        "The app secretly picks the conspirator. Everyone else sees the word on their hidden card; the conspirator only sees that they are the conspirator. Nobody knows who it is, not even the active player.",
        "Cards: first everyone, clockwise from the left neighbour, plays one card; then the active player plays a second card and everyone goes round again.",
        "Discussion: the active player says the word and explains their cards, then everyone in turn. Then vote with the tokens: who is the conspirator?",
        "The active player taps “Reveal the conspirator”. The turn passes to the left neighbour.",
      ],
      menu: "Menu", close: "Close", leave: "Leave the game", leaveQ: "Leave the game? Your seat will be freed.",
      endGame: "End the game", endQ: "End the game for everyone?", toLobby: "Back to the lobby", lobbyQ: "Send everyone back to the lobby? The current game ends.",
      skip: "Skip {n}’s turn", skipQ: "Skip {n}’s turn? It passes to the next player and is not counted.",
      lost: "Connection lost. Reconnecting…", round: "Round {r} of {t}", active: "Active",
      youActive: "You are the active player", writeWord: "Think of a word you will describe with two cards from your hand. Play the first card face up in the middle of the table.",
      wordPh: "Your word", dealBtn: "Deal the word", waitWord: "{n} is thinking of a word…", waitWordHint: "When the word is ready, a hidden card appears on your phone.",
      yourCard: "Your card", tapOpen: "Tap to open", tapClose: "Tap to close",
      word: "Word", yourWord: "Your word", conspirator: "Conspirator",
      consHint: "You are the conspirator. You don’t know the word: play your cards as if you did.",
      detHint: "You are a detective. Keep your screen hidden and find the conspirator.", activeHint: "Only you and the detectives know this word. Nobody knows who the conspirator is.",
      order: "Turn order", first: "Card 1", second: "Card 2", firstLine: "clockwise: {list}", secondLine: "{a}, then clockwise: {list}",
      thenDiscuss: "Then discussion and voting with the tokens.", opened: "Looked at their card: {x} of {y}",
      reveal: "Reveal the conspirator", revealQ: "Reveal the conspirator? Vote with the tokens first.", redeal: "Change the word",
      redealQ: "Type another word? The conspirator stays the same, the cards close.", waitReveal: "After the vote {n} reveals the conspirator.",
      midRound: "You joined mid-round. You get a card in the next round.",
      wasCons: "Conspirator", wasWord: "Word", nextRound: "Next round", nextActive: "Next active: {n}", results: "To the summary",
      waitNext: "{n} or the host starts the next round.",
      over: "Game over", overSub: "Everyone has been active. Count the victory point tokens from the box.",
      history: "Rounds", noRounds: "No revealed rounds.", oneMore: "One more lap", newGame: "New game (lobby)",
      waitHostEnd: "The host can start one more lap or a new game.",
      newRound: "New card! Open it.",
      err: {
        nameRequired: "Enter your name.", roomFull: "The game already has 8 players.", tooFewPlayers: "Too few players: at least 4 needed.",
        notInRoom: "You are not in this game.", hostOnly: "Only the host can do that.", stale: "This step is out of date.",
        badRequest: "Bad request.", activeOnly: "The active player types the word.", wordRequired: "Enter a word.",
        activeOrHost: "Only the active player or the host can do that.", serverFull: "The server is full, try later.",
        tooMany: "Too many attempts. Wait a few minutes.", noRoom: "No game with this code.", notFound: "Not found.",
        serverError: "Server error. Try again.", net: "No connection to the server. Check the internet.", odd: "The server sent an unexpected answer.",
        codeRequired: "Enter the 4-digit game code.", kicked: "The host removed you from this game.", gone: "This game no longer exists on the server.", out: "You are no longer in this game.",
      },
    },
  };
  let lang = store.get("lang") || "uk";
  if (!L[lang]) lang = "uk";
  const T = (k, p) => {
    let s = L[lang][k]; if (s == null) s = L.uk[k];
    if (typeof s !== "string") return s;
    return p ? s.replace(/\{(\w+)\}/g, (m, x) => (p[x] != null ? p[x] : m)) : s;
  };
  const E = code => L[lang].err[code] || L.uk.err[code] || code;

  const S = {
    view: null, code: store.get("room"), token: store.get("token:" + SERVER), name: store.get("name") || "",
    conn: "idle", es: null, menu: false, cardOpen: null, lastKey: null, lastPhase: null, draft: "",
  };
  const joinCode = (qs.get("room") || "").replace(/\D/g, "").slice(0, 4);

  const root = document.getElementById("root");
  const toastEl = document.getElementById("toast");
  let toastTimer = null;
  function toast(msg) {
    toastEl.textContent = msg; toastEl.hidden = false;
    clearTimeout(toastTimer); toastTimer = setTimeout(() => { toastEl.hidden = true; }, 3200);
  }
  const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const V = () => S.view;
  const G = () => S.view && S.view.game;
  const nameOf = id => { const p = V() && V().players.find(x => x.id === id); return p ? p.name : "—"; };
  const histName = (h, id) => (V() && V().players.some(x => x.id === id) ? nameOf(id) : (id === h.activeId ? h.activeName : h.conspiratorName) || "—");

  /* ---------- network ---------- */
  async function post(path, body) {
    try {
      const r = await fetch(api(path), { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const j = await r.json().catch(() => ({ ok: false, error: "odd" }));
      if (!j.ok && j.error !== "stale") toast(E(j.error || "serverError"));
      return j;
    } catch (e) {
      toast(E("net"));
      return { ok: false };
    }
  }
  function act(type, extra) {
    if (!S.code || !S.token) return Promise.resolve({ ok: false });
    unlockAudio(); keepAwake();
    return post("/api/action", Object.assign({ code: S.code, token: S.token, type }, extra || {})).then(j => { if (!j.ok) render(); return j; });
  }
  let retryTimer = null, retryDelay = 2000;
  function connect() {
    clearTimeout(retryTimer);
    if (S.es) S.es.close();
    S.conn = S.conn === "live" ? "lost" : "connecting";
    S.lastMsg = Date.now();
    const es = new EventSource(api(`/api/events?code=${encodeURIComponent(S.code)}&token=${encodeURIComponent(S.token)}`));
    S.es = es;
    es.addEventListener("ping", () => { S.lastMsg = Date.now(); });
    es.onmessage = e => {
      S.lastMsg = Date.now();
      let v; try { v = JSON.parse(e.data); } catch (err) { return; }
      if (v.kicked) { leave(S.quitting ? null : E("kicked")); S.quitting = false; return; }
      S.view = v; S.conn = "live"; retryDelay = 2000;
      onNewView();
      render();
    };
    es.onerror = () => {
      S.conn = "lost";
      if (es.readyState === 2) { es.close(); checkThenRetry(); }   // refused: room gone, or the server is restarting
      render();
    };
  }
  async function checkThenRetry() {
    try {
      const r = await fetch(api(`/api/check?code=${encodeURIComponent(S.code)}&token=${encodeURIComponent(S.token)}`));
      if (r.ok) { const j = await r.json(); if (!j.member) return leave(E(j.room ? "out" : "gone")); }
    } catch (e) { /* server unreachable: keep trying */ }
    clearTimeout(retryTimer);
    retryTimer = setTimeout(() => { if (S.code && S.token) connect(); }, retryDelay);
    retryDelay = Math.min(retryDelay * 2, 15000);
  }
  // a stream that silently died (phone slept, network switched) is replaced
  setInterval(() => { if (S.es && S.code && document.visibilityState === "visible" && Date.now() - S.lastMsg > 40000) connect(); }, 5000);
  function leave(msg) {
    clearTimeout(retryTimer);
    if (S.es) S.es.close();
    S.es = null; S.view = null; S.code = null; S.menu = false; store.set("room", null);
    render();
    if (msg) toast(msg);
  }
  async function enter(path, body) {
    const name = ((document.getElementById("nameInput") || {}).value || S.name).trim();
    if (!name) { toast(E("nameRequired")); return; }
    S.name = name; store.set("name", name);
    unlockAudio();
    const j = await post(path, Object.assign({ name, token: S.token }, body));
    if (!j.ok) return;
    S.token = j.token; S.code = j.code;
    store.set("token:" + SERVER, j.token); store.set("room", j.code);
    if (joinCode) history.replaceState(null, "", location.pathname + (SERVER === DEFAULT_SERVER ? "" : `?s=${encodeURIComponent(SERVER)}`));
    connect();
    render();
  }

  /* ---------- sound, vibration, wake ---------- */
  let actx = null, wake = null;
  function unlockAudio() {
    try { actx = actx || new (window.AudioContext || window.webkitAudioContext)(); if (actx.state === "suspended") actx.resume(); } catch (e) { actx = null; }
  }
  function chime(freqs) {
    try {
      if (!actx) return;
      const t0 = actx.currentTime;
      freqs.forEach((f, i) => {
        const o = actx.createOscillator(), g = actx.createGain(), d = i * 0.16;
        o.type = "sine"; o.frequency.value = f;
        g.gain.setValueAtTime(0.0001, t0 + d);
        g.gain.exponentialRampToValueAtTime(0.25, t0 + d + 0.02);
        g.gain.exponentialRampToValueAtTime(0.0001, t0 + d + 0.3);
        o.connect(g).connect(actx.destination); o.start(t0 + d); o.stop(t0 + d + 0.32);
      });
    } catch (e) {}
  }
  const buzz = p => { try { navigator.vibrate && navigator.vibrate(p); } catch (e) {} };
  async function keepAwake() {
    try { if (!wake && navigator.wakeLock && document.visibilityState === "visible") { wake = await navigator.wakeLock.request("screen"); wake.addEventListener("release", () => { wake = null; }); } } catch (e) { wake = null; }
  }
  // signals: a new card is dealt, you became the active player, the conspirator is revealed
  function onNewView() {
    const g = G(), you = V().you;
    const sig = g ? `${g.round}:${g.phase}:${g.key || ""}` : "lobby";
    const first = S.lastPhase === null;
    if (S.lastPhase === sig) return;
    S.lastPhase = sig;
    if (!g) return;
    if (g.key !== S.lastKey) { S.cardOpen = null; S.lastKey = g.key; }
    if (g.activeId !== you.id || g.round !== S.draftRound) S.draft = "";   // a draft never outlives the turn it was typed in
    S.draftRound = g.round;
    if (first) return;
    if (g.phase === "play" && g.role !== "waiting") { chime([660, 880]); buzz([180, 80, 180]); if (g.role !== "active") toast(T("newRound")); }
    else if (g.phase === "word" && g.activeId === you.id) { chime([520, 780]); buzz(200); }
    else if (g.phase === "reveal") { chime([440, 330]); buzz(120); }
  }

  /* ---------- pieces ---------- */
  const LOGO = `<svg viewBox="0 0 56 56" aria-hidden="true"><rect x="12" y="7" width="26" height="36" rx="3" fill="var(--paper)" stroke="var(--paper-edge)" stroke-width="1.5"/>
    <path d="M17 16h16M17 21h12M17 26h14" stroke="var(--paper-ink)" stroke-width="2" stroke-linecap="round" opacity=".45"/>
    <circle cx="35" cy="35" r="9.5" fill="none" stroke="var(--stamp)" stroke-width="3.5"/><path d="M42 42l7 7" stroke="var(--stamp)" stroke-width="4.5" stroke-linecap="round"/></svg>`;
  const langToggle = () => `<div class="lang" role="group" aria-label="Мова / Language">
    <button data-act="lang" data-v="uk" aria-pressed="${lang === "uk"}">UA</button><button data-act="lang" data-v="en" aria-pressed="${lang === "en"}">EN</button></div>`;
  function topBar() {
    const v = V(), you = v.you;
    const dot = S.conn === "live" ? "dot" : S.conn === "lost" ? "dot lost" : "dot off";
    return `<div data-live="top"><div class="top">
      <span class="chip gcode" title="${esc(T("code"))}"><span class="${dot}"></span>${esc(T("gameN", { c: v.code }))}</span>
      <span class="chip me"><span class="nm">${esc(you.name)}</span>${you.host ? `<span class="hs">· ${esc(T("host"))}</span>` : ""}</span>
      <button class="chip" data-act="menu">${esc(T("menu"))}</button>
    </div>
    ${S.conn === "lost" ? `<p class="reason">${esc(T("lost"))}</p>` : ""}</div>`;
  }
  const rulesList = () => `<ol>${T("rules").map(r => `<li>${esc(r)}</li>`).join("")}</ol>`;
  function seatsAfter(activeId) {
    const ids = V().players.map(p => p.id);
    const i = ids.indexOf(activeId);
    return ids.slice(i + 1).concat(ids.slice(0, Math.max(i, 0))).filter(id => id !== activeId);
  }

  /* ---------- screens ---------- */
  function home() {
    return `<div class="app">
      <div class="top"><span class="grow"></span>${langToggle()}</div>
      <header class="brand">${LOGO}<div><h1>${esc(T("title"))}</h1><p class="muted small">${esc(T("sub"))}</p></div></header>
      <div class="card">
        <div class="field"><label for="nameInput">${esc(T("yourName"))}</label><input type="text" id="nameInput" maxlength="20" autocomplete="nickname" value="${esc(S.name)}" placeholder="${esc(T("namePh"))}"></div>
      </div>
      ${joinCode ? `<div class="card"><span class="eyebrow">${esc(T("invited"))}</span><h2>${esc(T("gameN", { c: joinCode }))}</h2>
          <button class="btn" data-act="join" data-code="${esc(joinCode)}">${esc(T("join"))}</button></div>`
        : `<div class="card">
          <div class="field"><label for="codeInput">${esc(T("code"))}</label><input id="codeInput" inputmode="numeric" maxlength="4" autocomplete="off" placeholder="${esc(T("codePh"))}"></div>
          <button class="btn" data-act="join">${esc(T("join"))}</button>
          <p class="or">${esc(T("or"))}</p>
          <button class="btn ghost" data-act="create">${esc(T("create"))}</button>
        </div>`}
      <details class="rules card"><summary>${esc(T("howTo"))}</summary>${rulesList()}</details>
      <p class="small muted foot">${esc(T("unofficial"))}${!sameOrigin ? `<br>${esc(T("server"))}: ${esc(SERVER)}` : ""}</p>
    </div>`;
  }
  function lobby() {
    const v = V(), you = v.you, host = you.host, n = v.players.length;
    const link = location.origin + location.pathname + `?room=${v.code}` + (SERVER === DEFAULT_SERVER ? "" : `&s=${encodeURIComponent(SERVER)}`);
    const turns = v.settings.turns;
    const canStart = n >= v.min && n <= v.max;
    return `<div class="app">${topBar()}
      <div class="card">
        <span class="eyebrow">${esc(T("code"))}</span>
        <div class="share">
          <div class="sharecol">
            <div class="code">${esc(v.code)}</div>
            <button class="btn small ghost" data-act="copy" data-link="${esc(link)}">${esc(T("copy"))}</button>
          </div>
          <div class="qr" id="qr" data-link="${esc(link)}" aria-label="${esc(T("qr"))}"></div>
        </div>
        <p class="link">${esc(link)}</p>
      </div>
      <div class="card" data-live="players">
        <span class="eyebrow">${esc(T("seating"))} · ${n}/${v.max}</span>
        <ol class="plist seats">${v.players.map((p, i) => `<li><span class="num">${i + 1}</span><span class="dot${p.online ? "" : " off"}"></span><span class="n">${esc(p.name)}</span>${p.id === you.id ? `<span class="tag">${esc(T("you"))}</span>` : ""}${p.host ? `<span class="tag gold">${esc(T("host"))}</span>` : ""}
          ${host ? `<span class="tools"><button class="mini" data-act="move" data-id="${esc(p.id)}" data-dir="-1" aria-label="${esc(T("up"))}: ${esc(p.name)}" ${i === 0 ? "disabled" : ""}>↑</button><button class="mini" data-act="move" data-id="${esc(p.id)}" data-dir="1" aria-label="${esc(T("down"))}: ${esc(p.name)}" ${i === n - 1 ? "disabled" : ""}>↓</button>${p.id !== you.id ? `<button class="mini kick" data-act="kick" data-id="${esc(p.id)}" aria-label="${esc(T("kick", { n: p.name }))}">×</button>` : ""}</span>` : ""}</li>`).join("")}</ol>
        <p class="small muted">${esc(T("seatingHint"))}</p>
      </div>
      <div class="card" data-live="settings">
        <span class="label">${esc(T("turns"))}</span>
        <div class="seg four" role="group">${["auto", "1", "2", "3"].map(x => `<button data-act="turns" data-v="${x}" aria-pressed="${turns === x}" ${host ? "" : "disabled"}>${x === "auto" ? esc(T("auto")) : x}</button>`).join("")}</div>
        <p class="small muted">${esc(T("autoNote", { k: v.autoTurns, n }))}</p>
      </div>
      <div data-live="start" class="actions">
        ${host ? `<button class="btn" data-act="start" ${canStart ? "" : "disabled"}>${esc(T("start"))}</button>
          ${n < v.min ? `<p class="reason">${esc(T("needMin", { m: v.min }))}</p>` : n > v.max ? `<p class="reason">${esc(T("tooMany", { m: v.max }))}</p>` : ""}`
          : `<p class="muted center">${esc(T("waitHost"))}</p>`}
      </div>
      <details class="rules card"><summary>${esc(T("howTo"))}</summary>${rulesList()}</details>
    </div>`;
  }
  function header(g) {
    return `<div class="roundbar"><span class="round">${esc(T("round", { r: g.round, t: g.total }))}</span>
      <span class="act">${esc(T("active"))}: <b>${esc(nameOf(g.activeId))}</b></span></div>`;
  }
  function secretCard(g) {
    const open = S.cardOpen === g.key;
    let face;
    // the conspirator's card looks like everyone else's from across the table: same paper, same ink, same layout
    if (g.role === "conspirator") face = `<span class="eyebrow">${esc(T("yourCard"))}</span><div class="word" data-fit>${esc(T("conspirator"))}</div><p class="hint">${esc(T("consHint"))}</p>`;
    else face = `<span class="eyebrow">${esc(g.role === "active" ? T("yourWord") : T("yourCard"))}</span><div class="word" data-fit>${esc(g.word)}</div><p class="hint">${esc(g.role === "active" ? T("activeHint") : T("detHint"))}</p>`;
    return `<button class="secret${open ? " open" : ""}" data-act="card" aria-expanded="${open}">
      ${open ? `<span class="face">${face}<span class="tap">${esc(T("tapClose"))}</span></span>`
        : `<span class="back"><span class="seal" aria-hidden="true">${LOGO}</span><span class="eyebrow">${esc(T("yourCard"))}</span><span class="tap big">${esc(T("tapOpen"))}</span></span>`}
    </button>`;
  }
  function orderCard(g) {
    const rest = seatsAfter(g.activeId).filter(id => !g.participants || g.participants.includes(id)).map(nameOf).map(esc).join(" → ");
    const opened = g.participants ? `<p class="small muted" data-live="opened">${esc(T("opened", { x: g.opened.length, y: g.participants.length }))}</p>` : "";
    return `<div class="card">
      <span class="eyebrow">${esc(T("order"))}</span>
      <p><b>${esc(T("first"))}:</b> ${esc(T("firstLine", { list: "" }))}${rest}</p>
      <p><b>${esc(T("second"))}:</b> ${esc(T("secondLine", { a: nameOf(g.activeId), list: "" }))}${rest}</p>
      <p class="small muted">${esc(T("thenDiscuss"))}</p>
      ${opened}
    </div>`;
  }
  function gameScreen() {
    const v = V(), g = v.game, you = v.you, isActive = g.activeId === you.id;
    let stage = "";
    if (g.phase === "word") {
      if (isActive) stage = `<div class="card accent">
          <h2>${esc(T("youActive"))}</h2>
          <p>${esc(T("writeWord"))}</p>
          <form id="wordForm" class="field" autocomplete="off">
            <input type="text" id="wordInput" maxlength="40" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="${esc(T("wordPh"))}" value="${esc(S.draft)}">
            <button class="btn" type="submit">${esc(T("dealBtn"))}</button>
          </form>
        </div>`;
      else stage = `<div class="card center waiting"><div class="pulse" aria-hidden="true">${LOGO}</div>
          <h2>${esc(T("waitWord", { n: nameOf(g.activeId) }))}</h2><p class="muted">${esc(T("waitWordHint"))}</p></div>`;
    } else if (g.phase === "play") {
      if (g.role === "waiting") stage = `<div class="card center"><p>${esc(T("midRound"))}</p></div>${orderCard(g)}`;
      else stage = `${secretCard(g)}${orderCard(g)}
        ${isActive || you.host ? `<div class="actions">
          <button class="btn stamp" data-act="reveal">${esc(T("reveal"))}</button>
          <button class="btn quiet" data-act="redeal">${esc(T("redeal"))}</button></div>`
          : `<p class="muted center small">${esc(T("waitReveal", { n: nameOf(g.activeId) }))}</p>`}`;
    } else if (g.phase === "reveal") {
      const cons = g.conspiratorId === you.id;
      stage = `<div class="card verdict">
          <span class="eyebrow">${esc(T("wasCons"))}</span>
          <div class="who${cons ? " me" : ""}">${esc(nameOf(g.conspiratorId))}${cons ? ` <span class="tag">${esc(T("you"))}</span>` : ""}</div>
          <span class="eyebrow">${esc(T("wasWord"))}</span>
          <div class="word small" data-fit>${esc(g.word)}</div>
        </div>
        ${isActive || you.host ? `<div class="actions"><button class="btn" data-act="next">${esc(g.next ? T("nextRound") : T("results"))}${g.next ? `<small>${esc(T("nextActive", { n: nameOf(g.next) }))}</small>` : ""}</button></div>`
          : `<p class="muted center small">${esc(T("waitNext", { n: nameOf(g.activeId) }))}</p>`}`;
    } else if (g.phase === "over") {
      stage = `<div class="card center"><h2>${esc(T("over"))}</h2><p class="muted">${esc(T("overSub"))}</p></div>
        ${historyCard(g)}
        ${you.host ? `<div class="actions"><button class="btn" data-act="more">${esc(T("oneMore"))}</button><button class="btn ghost" data-act="lobby">${esc(T("newGame"))}</button></div>`
          : `<p class="muted center small">${esc(T("waitHostEnd"))}</p>`}`;
    }
    return `<div class="app">${topBar()}${g.phase !== "over" ? header(g) : ""}<div class="stage">${stage}</div>
      ${g.phase !== "over" && g.history.length ? `<details class="card hist"><summary>${esc(T("history"))} · ${g.history.length}</summary>${historyList(g)}</details>` : ""}</div>`;
  }
  const historyList = g => g.history.length
    ? `<ol class="histlist">${g.history.map(h => `<li><b>${esc(h.word)}</b><span class="muted small">${esc(T("active"))}: ${esc(histName(h, h.activeId))} · ${esc(T("wasCons"))}: ${esc(histName(h, h.conspiratorId))}</span></li>`).join("")}</ol>`
    : `<p class="muted">${esc(T("noRounds"))}</p>`;
  const historyCard = g => `<div class="card"><span class="eyebrow">${esc(T("history"))}</span>${historyList(g)}</div>`;

  function menuSheet() {
    const v = V(), g = v.game, host = v.you.host;
    const items = [];
    if (host && g && g.phase === "word" && g.activeId !== v.you.id) items.push(`<button class="btn ghost" data-act="skip">${esc(T("skip", { n: nameOf(g.activeId) }))}</button>`);
    if (host && g && g.phase !== "over") items.push(`<button class="btn ghost" data-act="end">${esc(T("endGame"))}</button>`);
    if (host && g) items.push(`<button class="btn ghost" data-act="lobby">${esc(T("toLobby"))}</button>`);
    items.push(`<button class="btn ghost danger" data-act="quit">${esc(T("leave"))}</button>`);
    return `<div class="sheet-bg" data-act="closeMenu"></div><div class="sheet" role="dialog" aria-label="${esc(T("menu"))}">
      <div class="row"><span class="grow eyebrow">${esc(T("menu"))}</span>${langToggle()}</div>
      ${items.join("")}
      <details class="rules"><summary>${esc(T("howTo"))}</summary>${rulesList()}</details>
      <button class="btn" data-act="closeMenu">${esc(T("close"))}</button></div>`;
  }

  /* ---------- render ---------- */
  function screenKey() {
    const g = G();
    if (!S.code || !V()) return "home";
    return g ? `game:${g.phase}:${g.round}:${g.key || ""}:${S.menu}` : `lobby:${S.menu}`;
  }
  let lastScreen = null;
  function render() {
    document.documentElement.lang = lang === "uk" ? "uk" : "en";
    const key = screenKey();
    let html;
    if (!S.code || !V()) html = home();
    else if (!G()) html = lobby();
    else html = gameScreen();
    if (S.menu && V()) html += menuSheet();
    const typing = document.activeElement && root.contains(document.activeElement) && document.activeElement.tagName === "INPUT";
    if (typing && key === lastScreen) {
      // keep the keyboard up on phones: refresh only the live parts
      const tpl = document.createElement("template"); tpl.innerHTML = html;
      for (const el of tpl.content.querySelectorAll("[data-live]")) {
        const cur = root.querySelector(`[data-live="${el.dataset.live}"]`);
        if (cur) cur.replaceWith(el);
      }
    } else {
      root.innerHTML = html;
      lastScreen = key;
    }
    drawQr(); fitWords();
  }
  function drawQr() {
    const el = document.getElementById("qr");
    if (!el || el.dataset.done === el.dataset.link || !window.QRCode) return;
    el.innerHTML = "";
    try { new window.QRCode(el, { text: el.dataset.link, width: 132, height: 132, colorDark: "#14171F", colorLight: "#FFFFFF" }); el.dataset.done = el.dataset.link; } catch (e) {}
  }
  // long words shrink to fit the card; a phrase that still does not fit wraps onto more lines
  function fitWords() {
    for (const el of root.querySelectorAll("[data-fit]")) {
      el.style.fontSize = ""; el.classList.remove("wrap");
      let size = parseFloat(getComputedStyle(el).fontSize), guard = 0;
      while (el.scrollWidth > el.clientWidth + 1 && size > 22 && guard++ < 40) { size -= 2; el.style.fontSize = size + "px"; }
      if (el.scrollWidth > el.clientWidth + 1) el.classList.add("wrap");
    }
  }

  /* ---------- events ---------- */
  let cardTimer = null;
  root.addEventListener("click", async e => {
    const b = e.target.closest("[data-act]");
    if (!b || b.disabled) return;
    const a = b.dataset.act, g = G();
    switch (a) {
      case "lang": lang = b.dataset.v; store.set("lang", lang); render(); return;
      case "create": return enter("/api/create", {});
      case "join": {
        const code = b.dataset.code || ((document.getElementById("codeInput") || {}).value || "").replace(/\D/g, "");
        if (!/^\d{4}$/.test(code)) { toast(E("codeRequired")); return; }
        return enter("/api/join", { code });
      }
      case "copy": {
        const link = b.dataset.link;
        try { await navigator.clipboard.writeText(link); toast(T("copied")); }
        catch (err) { if (navigator.share) navigator.share({ url: link }).catch(() => {}); else toast(link); }
        return;
      }
      case "move": return act("move", { id: b.dataset.id, dir: Number(b.dataset.dir) });
      case "kick": return act("kick", { id: b.dataset.id });
      case "turns": return act("settings", { turns: b.dataset.v });
      case "start": return act("start");
      case "card": {
        if (!g) return;
        clearTimeout(cardTimer);
        if (S.cardOpen === g.key) { S.cardOpen = null; render(); return; }
        S.cardOpen = g.key; render();
        cardTimer = setTimeout(() => { if (S.cardOpen) { S.cardOpen = null; render(); } }, 12000);
        if (g.role !== "active" && !g.opened_me) act("opened", { key: g.key });
        return;
      }
      case "reveal": if (confirm(T("revealQ"))) act("reveal"); return;
      case "redeal": if (confirm(T("redealQ"))) { S.draft = g && g.word ? g.word : ""; act("redeal"); } return;
      case "next": return act("next");
      case "more": return act("more");
      case "menu": S.menu = true; render(); return;
      case "closeMenu": S.menu = false; render(); return;
      case "skip": if (confirm(T("skipQ", { n: nameOf(g.activeId) }))) { S.menu = false; act("skip"); } return;
      case "end": if (confirm(T("endQ"))) { S.menu = false; act("end"); } return;
      case "lobby": if (confirm(T("lobbyQ"))) { S.menu = false; act("lobby"); } return;
      case "quit": if (confirm(T("leaveQ"))) { S.quitting = true; const r = await act("quit"); if (r.ok) { if (S.code) leave(); } else S.quitting = false; } return;
    }
  });
  root.addEventListener("submit", async e => {
    if (e.target.id !== "wordForm") return;
    e.preventDefault();
    const inp = document.getElementById("wordInput");
    const word = (inp.value || "").trim();
    if (!word) { toast(E("wordRequired")); return; }
    inp.blur();
    const r = await act("word", { word });
    if (r.ok) S.draft = "";
  });
  root.addEventListener("input", e => { if (e.target.id === "wordInput") S.draft = e.target.value; });
  root.addEventListener("keydown", e => {
    if (e.key === "Enter" && (e.target.id === "codeInput" || e.target.id === "nameInput") && !S.code) {
      e.preventDefault();
      const btn = root.querySelector('[data-act="join"]');
      if (btn && (e.target.id === "codeInput" || joinCode)) btn.click();
    }
  });
  window.addEventListener("resize", fitWords);
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") { if (S.cardOpen) { S.cardOpen = null; render(); } return; }   // the card closes when the phone is put away
    keepAwake();
    if (S.code && S.token && (!S.es || S.es.readyState === 2 || Date.now() - S.lastMsg > 10000)) connect();
  });
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(fitWords).catch(() => {});

  if (S.code && S.token && !(joinCode && joinCode !== S.code)) connect();
  else if (joinCode && joinCode !== S.code) { S.code = null; }
  render();
})();
