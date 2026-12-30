(function () {
  const $ = id => document.getElementById(id);
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const { toInt, toStr, HZ, suitOf } = MJ;
  const SN = { w: '万', t: '条', b: '筒' };
  const RULE = { sichuan: '川麻血战', hongzhong: '红中麻将' };
  const WHO = {
    me: { n: '你', s: '我', c: '#d8362a' },
    claude: { n: 'Claude', s: 'C', c: '#c9683f' },
    codex: { n: 'Codex', s: 'X', c: '#2b2f36' },
    gemini: { n: 'Gemini', s: 'G', c: '#3f6fe0' },
    deepseek: { n: 'DeepSeek', s: 'D', c: '#6a45c9' },
    pc1: { n: '电脑甲', s: '甲', c: '#6b7a72' },
    pc2: { n: '电脑乙', s: '乙', c: '#6b7a72' },
    pc3: { n: '电脑丙', s: '丙', c: '#6b7a72' },
  };
  const SLOTS = ['codex', 'gemini', 'deepseek'];
  const seal = k => `<b class="seal" style="--c:${WHO[k].c}">${WHO[k].s}</b>`;
  const sleep = ms => new Promise(r => setTimeout(r, ms));

  // ---------- 存档 ----------
  const store = {
    get(k, d) { try { const v = localStorage.getItem('hzcm-' + k); return v ? JSON.parse(v) : d; } catch { return d; } },
    set(k, v) { try { localStorage.setItem('hzcm-' + k, JSON.stringify(v)); } catch { } },
    del(k) { try { localStorage.removeItem('hzcm-' + k); } catch { } },
  };
  const cfg = Object.assign({ rule: 'sichuan', seats: ['me', 'claude', 'pc1', 'pc2'], layout: 'land', speed: 'mid', sound: true, haidi: false }, store.get('cfg', {}));
  const codes = store.get('codes', {});      // {codex:{code,ok}}
  const drafts = store.get('drafts', {});
  const faults = store.get('faults', {});
  let sess = store.get('sess', null);        // 这一桌：总分、局数、正在打的那局
  const saveCfg = () => store.set('cfg', cfg);
  const ready = k => !SLOTS.includes(k) || !!(codes[k] && codes[k].ok) || !!Host.builtin[k];
  cfg.seats = cfg.seats.map((k, i) => (WHO[k] && ready(k) ? k : 'pc' + i));
  // 新装进来的 AI 第一次出现时，自动顶掉一个普通电脑
  cfg.met = cfg.met || [];
  SLOTS.filter(k => Host.builtin[k] && !cfg.met.includes(k)).forEach(k => {
    cfg.met.push(k);
    const i = cfg.seats.findIndex(s => s.startsWith('pc'));
    if (i > 0 && !cfg.seats.includes(k)) cfg.seats[i] = k;
  });
  saveCfg();

  const agents = {};
  const codeOf = k => (codes[k] && codes[k].ok ? codes[k].code : Host.builtin[k] || '');
  function agentFor(k) {
    if (agents[k]) return agents[k];
    if (codes[k] && codes[k].ok) return (agents[k] = new Host.WorkerBot(codes[k].code));
    if (Host.builtin[k]) return (agents[k] = new Host.WorkerBot(Host.builtin[k]));
    return (agents[k] = Host.localAgent(MJ.Basic));
  }

  // ---------- 横竖 ----------
  function fit() {
    const tall = innerHeight > innerWidth, land = !tall || cfg.layout === 'land', rot = tall && land, st = document.documentElement.style;
    st.setProperty('--W', (rot ? innerHeight : innerWidth) + 'px'); st.setProperty('--H', (rot ? innerWidth : innerHeight) + 'px');
    document.body.classList.toggle('land', land); document.body.classList.toggle('rot', rot);
  }
  addEventListener('resize', fit); fit();

  // ---------- 声音 ----------
  let ac;
  function clack(v = 1, f = 1900) {
    if (!cfg.sound) return;
    try {
      ac = ac || new (window.AudioContext || window.webkitAudioContext)();
      if (ac.state === 'suspended') ac.resume();
      const t = ac.currentTime, n = ac.createBuffer(1, 1600, ac.sampleRate), d = n.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * Math.exp(-i / 160);
      const s = ac.createBufferSource(), b = ac.createBiquadFilter(), g = ac.createGain();
      s.buffer = n; b.type = 'bandpass'; b.frequency.value = f; b.Q.value = 1.4; g.gain.value = 0.9 * v;
      s.connect(b); b.connect(g); g.connect(ac.destination); s.start(t);
    } catch { }
  }

  // ---------- 首页 ----------
  $('fan').innerHTML = [0, 9, HZ, 26, 13].map((t, i) => tileHTML(t, '', `style="transform:rotate(${(i - 2) * 9}deg)"`)).join('');
  function drawHome() {
    $('home').hidden = false; $('game').hidden = true;
    document.querySelectorAll('.seat[data-seat]').forEach(b => {
      const k = cfg.seats[b.dataset.seat];
      b.innerHTML = `${seal(k)}<span>${WHO[k].n}</span>`;
      b.setAttribute('aria-label', { 1: '下家', 2: '对家', 3: '上家' }[b.dataset.seat] + '：' + WHO[k].n + '，点击换人');
    });
    document.querySelectorAll('[data-rule]').forEach(b => b.setAttribute('aria-checked', b.dataset.rule === cfg.rule));
    const r = $('resume');
    r.hidden = !sess;
    if (sess) r.textContent = `继续上一桌（${RULE[sess.rule]}，你 ${sess.totals[0]} 分）`;
    $('start').textContent = sess ? '新开一桌，从 0 分打' : '开打';
  }
  document.querySelectorAll('.seat[data-seat]').forEach(b => b.onclick = () => pickSeat(+b.dataset.seat));
  document.querySelectorAll('[data-rule]').forEach(b => b.onclick = () => { cfg.rule = b.dataset.rule; saveCfg(); drawHome(); });
  document.querySelectorAll('[data-open]').forEach(b => b.onclick = () => ({ codes: openCodes, rules: openRules, settings: openSettings, replay: () => openReplay(0) }[b.dataset.open]()));

  // ---------- 弹层 ----------
  let onClose = null, lastFocus = null;
  function sheet(title, html, close) {
    lastFocus = document.activeElement;
    $('sheetTitle').textContent = title; $('sheetBody').innerHTML = html; $('sheetBody').scrollTop = 0;
    $('sheet').classList.toggle('ing', !$('game').hidden); $('sheet').hidden = false; onClose = close || null; $('sheetClose').focus({ preventScroll: true });
  }
  function closeSheet() { $('sheet').hidden = true; const f = onClose; onClose = null; if (lastFocus && lastFocus.isConnected) lastFocus.focus({ preventScroll: true }); if (f) f(); }
  $('sheetClose').onclick = closeSheet;
  $('sheet').onclick = e => { if (e.target === $('sheet')) closeSheet(); };
  addEventListener('keydown', e => { if (e.key === 'Escape' && !$('sheet').hidden) closeSheet(); });

  function pickSeat(i) {
    const list = ['claude', ...SLOTS, 'pc' + i];
    sheet('谁坐' + { 1: '下家', 2: '对家', 3: '上家' }[i], list.map(k => `<button class="pick" data-k="${k}" aria-pressed="${cfg.seats[i] === k}">${seal(k)}<span>${WHO[k].n}<small>${
      k.startsWith('pc') ? '普通水平，补位用' : k === 'claude' ? '已就位' : ready(k) ? '代码已就位' : '还没放代码，点这里去放'}</small></span></button>`).join(''));
    $('sheetBody').querySelectorAll('.pick').forEach(b => b.onclick = () => {
      const k = b.dataset.k;
      if (!ready(k)) return openCodes(k);
      seat(i, k); closeSheet();
    });
  }
  function seat(i, k) {
    const j = cfg.seats.indexOf(k);
    if (j > 0 && j !== i) cfg.seats[j] = cfg.seats[i].startsWith('pc') ? 'pc' + j : cfg.seats[i];
    cfg.seats[i] = k; saveCfg(); drawHome();
  }

  // ---------- 放 AI 代码 ----------
  function openCodes(focus) {
    sheet('放 AI 代码', `
      <p>1. 复制邀请词，发给 Codex、Gemini、DeepSeek。</p>
      <div class="acts2"><button class="btn main" id="cpPrompt">复制邀请词</button></div>
      <p class="note" id="cpNote" role="status"></p><textarea id="promptText" readonly hidden aria-label="邀请词"></textarea>
      <p>2. 把它们回的代码整段粘到下面，试跑通过就能入座。代码只存在这台手机的浏览器里。</p>
      ${SLOTS.map(k => `<div class="slot" data-k="${k}"><div class="hd">${seal(k)}<div><b>${WHO[k].n}</b><div class="note st" role="status"></div></div></div>
        <textarea id="code-${k}" aria-label="${WHO[k].n} 的代码" autocapitalize="off" autocorrect="off" spellcheck="false" placeholder="粘贴 ${WHO[k].n} 写的 JS"></textarea>
        <div class="acts2"><button class="btn main save">试跑并入座</button><button class="btn clr">清掉</button></div><div class="note bad er"></div><div class="acts2"><button class="btn cpErr" hidden>复制报错，发回给它改</button></div></div>`).join('')}`, drawHome);
    $('cpPrompt').onclick = async () => {
      try { await navigator.clipboard.writeText(PROMPT); $('cpNote').textContent = '已复制，去粘给它们吧。'; }
      catch { const t = $('promptText'); t.hidden = false; t.value = PROMPT; t.focus(); t.select(); $('cpNote').textContent = '自动复制被拦了，下面已全选，长按点“拷贝”。'; }
    };
    $('sheetBody').querySelectorAll('.slot').forEach(el => {
      const k = el.dataset.k, ta = el.querySelector('textarea'), st = el.querySelector('.st'), er = el.querySelector('.er'), ce = el.querySelector('.cpErr');
      const show = (msg, cls = '') => { st.textContent = msg; st.className = 'note st ' + cls; };
      const err = list => {
        er.textContent = list && list.length ? '最近出错（由普通电脑代打了那一步）：' + list[0].text : '';
        ce.hidden = !(list && list.length);
        ce.onclick = async () => { const t = '你写的麻将程序运行时出错了，请修好后重新给我完整代码：\n' + list.map(x => '- ' + x.text).join('\n'); try { await navigator.clipboard.writeText(t); ce.textContent = '已复制'; } catch { er.textContent = t; } };
      };
      ta.value = drafts[k] != null ? drafts[k] : codes[k] ? codes[k].code : '';
      ta.oninput = () => { drafts[k] = ta.value; store.set('drafts', drafts); };
      show(codes[k] && codes[k].ok ? '已就位' : Host.builtin[k] ? '已就位（自带）' : '还没放代码', ready(k) ? 'ok' : '');
      err(faults[k]);
      el.querySelector('.clr').onclick = () => {
        ta.value = ''; delete drafts[k]; delete codes[k]; delete faults[k]; store.set('drafts', drafts); store.set('codes', codes); store.set('faults', faults);
        if (agents[k]) { agents[k].stop(); delete agents[k]; }
        if (!ready(k)) cfg.seats = cfg.seats.map((s, i) => (s === k ? 'pc' + i : s));
        saveCfg(); err(null); show(ready(k) ? '已就位（自带）' : '还没放代码');
      };
      el.querySelector('.save').onclick = async e => {
        const btn = e.currentTarget, code = Host.cleanCode(ta.value);
        if (!code) return show('先把代码粘进来', 'bad');
        btn.disabled = true; show('试跑中…');
        const r = await trial(k, code, m => show(m));
        btn.disabled = false; err(r.errors);
        if (r.fatal) return show(r.fatal, 'bad');
        codes[k] = { code, ok: true }; store.set('codes', codes);
        drafts[k] = code; store.set('drafts', drafts);
        faults[k] = r.errors; store.set('faults', faults);
        if (agents[k]) { agents[k].stop(); delete agents[k]; }
        let where = '';
        if (!cfg.seats.includes(k)) { const i = cfg.seats.findIndex(s => s.startsWith('pc')); if (i > 0) { cfg.seats[i] = k; saveCfg(); } else where = '。座位满了，回首页点座位换它上'; }
        show(`试跑 ${r.games} 局通过${r.errors.length ? `，但有 ${r.count} 次出错` : '，没有出错'}${where || '，已入座'}`, r.errors.length ? '' : 'ok');
      };
    });
    if (typeof focus === 'string') { const t = $('code-' + focus); t.closest('.slot').scrollIntoView({ block: 'start' }); }
  }
  async function trial(k, code, say) {
    const bot = new Host.WorkerBot(code);
    try { await bot.start(); } catch (e) { return { fatal: e.message, errors: [] }; }
    const errors = []; let count = 0, games = 0, asked = 0;
    for (let g = 0; g < 10; g++) {
      const h = new MJ.Hand({ rule: g % 2 ? 'hongzhong' : 'sichuan', seed: 77 + g, dealer: g % 4, names: ['甲', WHO[k].n, '乙', '丙'],
        agents: [0, 1, 2, 3].map(i => (i === 1 ? { ask: (...a) => { asked++; return bot.ask(...a); } } : Host.localAgent(MJ.Basic))),
        onEvent: (t, d) => { if (t === 'fault' && d.seat === 1) { count++; const text = `${d.kind}: ${d.msg}`; if (errors.length < 5 && !errors.some(x => x.text === text)) errors.push({ text }); } } });
      await h.play(); games++; say(`试跑中… ${games}/10 局`);
      if (count > 40) break;
    }
    bot.stop();
    if (count > asked * 0.5) return { fatal: '一半以上的步骤都出错，先发回给它改改', errors };
    return { games, count, errors };
  }

  // ---------- 规则、设置 ----------
  function openRules() {
    sheet('规则', `<h3>川麻血战到底</h3><ul>
      <li>108 张。先换三张（同花色），再定缺；手里有缺的花色要先打掉。不能吃，能碰、能杠，一炮多响。</li>
      <li>胡了离场，剩下的接着打，到三家胡牌或牌摸完。</li>
      <li>分数是 2 的番数次方，不封顶。点炮的人付；自摸每个没胡的人付，每家多 1 分。</li></ul>
      <table class="led"><tr><td>平胡</td><td>0 番</td></tr><tr><td>大对子</td><td>1 番</td></tr><tr><td>金钩钓、七对、清一色</td><td>2 番</td></tr><tr><td>龙七对、清大对</td><td>3 番</td></tr><tr><td>清七对、清金钩钓</td><td>4 番</td></tr><tr><td>清龙七对</td><td>5 番</td></tr><tr><td>每多一根；杠上花、杠上炮、抢杠</td><td>各 +1 番</td></tr></table>
      <ul><li>杠分：巴杠每家 1 分，暗杠每家 2 分，点杠的人付 2 分。杠完接着顺摸。</li>
      <li>点杠后杠上花：点杠的人一个人包几家的分。杠上炮：刚收的杠分转给胡牌的人，几家同时胡就平分。</li>
      <li>牌摸完：没叫的按对方最小的胡法赔给有叫的，并退回杠分；花猪赔没胡的非花猪每家至少 8 分。</li>
      <li>下一局庄家是先胡的人；第一把就一炮多响，点炮的人坐庄。</li></ul>
      <h3>红中麻将</h3><ul><li>112 张，4 张红中当万能牌。不能吃，能碰、能杠，只能自摸，没有抢杠胡。</li>
      <li>七对能胡，起手四张红中直接胡，胡了这局就结束。</li>
      <li>抓码：胡家手里有红中抓 4 张，没有抓 6 张；中 n 张 1、5、9，每家付 n+1 分。牌墙不够就剩几张抓几张。</li>
      <li>杠分和川麻一样；没人胡就流局，杠分退回。赢家坐下一局的庄。</li></ul>`);
  }
  function openSettings() {
    const seg = (k, opts) => `<div class="seg" role="radiogroup" data-k="${k}">${opts.map(([v, t]) => `<button role="radio" data-v="${v}" aria-checked="${String(cfg[k]) === String(v)}">${t}</button>`).join('')}</div>`;
    sheet('设置', `<div class="set"><span>手机竖着拿时</span>${seg('layout', [['land', '横桌'], ['tall', '竖桌']])}</div><div class="set"><span>出牌快慢</span>${seg('speed', [['slow', '慢'], ['mid', '中'], ['fast', '快']])}</div>
      <div class="set"><span>声音</span>${seg('sound', [[true, '开'], [false, '关']])}</div>
      <div class="set"><span>川麻海底加 1 番<br><small class="note">最后一张自摸或点炮，下一局生效</small></span>${seg('haidi', [[true, '加'], [false, '不加']])}</div>`);
    $('sheetBody').querySelectorAll('.seg button').forEach(b => b.onclick = () => {
      const k = b.parentNode.dataset.k; cfg[k] = b.dataset.v === 'true' ? true : b.dataset.v === 'false' ? false : b.dataset.v; saveCfg();
      b.parentNode.querySelectorAll('button').forEach(x => x.setAttribute('aria-checked', x === b)); fit(); clack();
    });
  }

  // ---------- 打牌 ----------
  const hist = store.get('hist', []);       // 最近 20 局，复盘和复算用
  let down = [];                            // 没跑起来、由普通电脑代打的座位
  let G = null, run = 0, ui = {}, live = false;
  const inGame = v => { try { v ? sessionStorage.setItem('hzcm-in', '1') : sessionStorage.removeItem('hzcm-in'); } catch { } };
  $('start').onclick = () => {
    if (sess && !$('start').dataset.sure && sess.handNo > 1) { $('start').dataset.sure = 1; $('start').textContent = '上一桌的分会清掉，再点一次确认'; return; }
    delete $('start').dataset.sure;
    sess = { rule: cfg.rule, seats: cfg.seats.slice(), totals: [0, 0, 0, 0], dealer: (Math.random() * 4) | 0, handNo: 1, hand: null };
    clack(); playHand();
  };
  $('resume').onclick = () => { clack(); playHand(); };
  $('quit').onclick = () => { run++; ui = {}; inGame(false); drawHome(); };
  $('logBtn').onclick = openLog;

  async function playHand() {
    const my = ++run;
    $('home').hidden = true; $('game').hidden = false; $('sheet').hidden = true; inGame(true);
    sess.seats = sess.seats.map((k, i) => (WHO[k] && ready(k) ? k : 'pc' + i));
    if (!sess.hand) sess.hand = { seed: (Math.random() * 2 ** 32) >>> 0, answers: {}, haidi: cfg.haidi };
    store.set('sess', sess);
    const hand = sess.hand, resuming = Object.keys(hand.answers).length;
    live = !resuming; ui = {};
    const codes4 = await Promise.all(sess.seats.map(k => (k === 'me' ? 'human' : k.startsWith('pc') ? 'basic' : Replay.sha(codeOf(k)))));
    if (my !== run) return;
    if (!hand.hash && !resuming) {
      Object.assign(hand, { f: 3, v: MJ.VERSION, rule: sess.rule, dealer: sess.dealer, haidi: !!hand.haidi, seats: sess.seats.slice(), codes: codes4, salt: Replay.salt(), src: {} });
      hand.hash = await Replay.hash(hand); if (my !== run) return;
      store.set('sess', sess);
    }
    down = [];
    sess.seats.forEach((k, i) => { const a = i && agentFor(k); if (a && a.start) a.start().catch(e => { if (my !== run) return; down[i] = e.message; noteFault({ seat: i, kind: '启动', msg: e.message }); if (G) draw(); }); });
    $('title').textContent = `${RULE[sess.rule]} 第 ${sess.handNo} 局`;
    const dead = () => my !== run;
    const never = new Promise(() => {});
    const h = G = new MJ.Hand({
      rule: sess.rule, seed: hand.seed, dealer: sess.dealer, haidi: hand.haidi, replay: { ...hand.answers }, names: sess.seats.map(k => WHO[k].n),
      onAnswer: (id, a, m) => {
        if (dead()) return;
        hand.answers[id] = a;
        if (hand.src) hand.src[id] = { seat: m.seat, kind: m.kind, by: m.sub ? 'basic' : sess.seats[m.seat], ...(hand.codes[m.seat] !== codes4[m.seat] ? { swap: true, code: codes4[m.seat] } : {}), ...(m.sub ? { sub: true, why: String(m.why).slice(0, 160) } : {}) };
        store.set('sess', sess);
      },
      onEvent: (t, d) => (dead() ? never : t === 'fault' ? noteFault(d) : live || t === 'end' ? show(t, d) : undefined),
      agents: sess.seats.map((k, i) => ({
        ask: async (kind, view, opt) => {
          if (dead()) return never;
          if (!live) { live = true; draw(); }
          if (i === 0) return human(kind, view, opt);
          const [r] = await Promise.all([agentFor(k).ask(kind, view, opt).then(v => ({ v }), e => ({ e })), sleep(kind === 'onTurn' ? pace(430) : 0)]);
          if (dead()) return never;
          if (r.e) throw r.e;
          return r.v;
        },
      })),
    });
    let r;
    try { r = await h.play(); } catch (e) {
      if (dead()) return;
      if (!e.replay) throw e;
      sess.hand = null; store.set('sess', sess); G = null; // 存档坏了：这局作废重发，总分不动
      playHand(); setTimeout(() => sheet('这局的存档坏了', `<p>${esc(e.message)}</p><p>已经作废重新发牌，总分没有变。</p>`), 300); return;
    }
    if (dead()) return;
    r.deltas.forEach((d, i) => { sess.totals[i] += d; });
    hist.unshift({ v: hand.v || MJ.VERSION, at: Date.now(), no: sess.handNo, rule: sess.rule, seed: hand.seed, salt: hand.salt, hash: hand.hash, dealer: sess.dealer, haidi: !!hand.haidi, seats: (hand.seats || sess.seats).slice(), answers: hand.answers, deltas: r.deltas, ...(hand.f ? { f: hand.f, codes: hand.codes, src: hand.src } : {}) });
    hist.length = Math.min(hist.length, 20); store.set('hist', hist);
    sess.dealer = r.nextDealer; sess.handNo++; sess.hand = null;
    store.set('sess', sess);
    draw(); endSheet(h, r);
  }
  function pace(ms) { return ms * ({ slow: 1.7, mid: 1, fast: 0.4 }[cfg.speed]) * (G && G.players[0].hu ? 0.45 : 1); }
  function noteFault(d) {
    const k = sess.seats[d.seat]; if (k === 'me') return;
    const text = `${sess.rule} ${d.kind}: ${d.msg}`, l = faults[k] || (faults[k] = []);
    if (!l.some(x => x.text === text)) { l.unshift({ text }); l.length = Math.min(l.length, 5); store.set('faults', faults); }
  }

  let before = null;
  const sumOf = a => a[0] + a[1];
  async function show(type, d) {
    const old = before || [0, 0, 0, 0];
    const now = G.players.map(p => p.delta);
    before = now;
    if (type === 'deal') before = [0, 0, 0, 0];
    if (type === 'exchangeStart') { ui.msg = `骰子 ${sumOf(G.exchangeInfo.dice)} 点，${G.exchangeInfo.text}`; return; }
    if (type === 'exchanged') { ui.got = G.players[0].got.slice(); }
    if (type === 'missing') { ui.got = null; ui.msg = ''; }
    ui.sel = null;
    draw();
    const burst = (seat, text) => { const el = document.querySelector('.p' + seat); if (!el) return; const b = document.createElement('div'); b.className = 'burst'; b.textContent = text; el.append(b); setTimeout(() => b.remove(), 1200); };
    now.forEach((v, i) => { const x = v - old[i]; if (!x || type === 'deal') return; const el = document.querySelector('.p' + i); const g = document.createElement('span'); g.className = 'gain ' + (x > 0 ? 'up' : 'dn'); g.textContent = (x > 0 ? '+' : '') + x; el.append(g); setTimeout(() => g.remove(), 1700); });
    if (type === 'deal') { clack(1, 900); await sleep(pace(500)); }
    if (type === 'draw') await sleep(pace(90));
    if (type === 'discard') { clack(); await sleep(pace(330)); }
    if (type === 'peng') { clack(1.2, 1200); burst(d.seat, '碰'); await sleep(pace(750)); }
    if (type === 'gang') { clack(1.2, 1000); burst(d.seat, '杠'); await sleep(pace(850)); }
    if (type === 'hu') { clack(1.4, 700); d.seats.forEach(s => burst(s, d.extra === '抢杠' ? '抢杠胡' : d.self && !d.four ? '自摸' : '胡')); await sleep(Math.max(900, pace(1300))); }
    if (type === 'missing') await sleep(pace(500));
    if (type === 'end') { before = null; await sleep(500); }
  }

  // 在我眼里还剩几张
  function leftOf(t) {
    let n = 4;
    G.players.forEach(p => { n -= p.discards.filter(x => x === t).length; p.melds.forEach(m => { if (m.tile === t) n -= m.type === 'peng' ? 3 : 4; }); });
    n -= G.players[0].hand.filter(x => x === t).length;
    G.players.forEach(p => { if (p.hu && p.hu.tile === t && p.hu.self) n--; });
    const shots = new Set(); G.players.forEach(p => { if (p.hu && p.hu.tile === t && !p.hu.self) shots.add(p.hu.from); });
    return Math.max(0, n - shots.size);
  }
  function waitText(hand) {
    const p = G.players[0], ws = MJ.waits(hand, G.rule, p.missing, p.melds);
    if (!ws.length) return '';
    if (ws.length > 9) return `听 ${ws.length} 种牌，共剩 ${ws.reduce((s, t) => s + leftOf(t), 0)} 张`;
    return '听' + ws.map(t => `${tileHTML(t)}×${leftOf(t)}`).join('');
  }

  function meld(m) {
    const n = m.type === 'peng' ? 3 : 4;
    return `<span class="m" aria-label="${{ peng: '碰', minggang: '点杠', bugang: '巴杠', angang: '暗杠' }[m.type]}">${Array.from({ length: n }, (_, i) => (m.type === 'angang' && (i === 0 || i === 3) ? tileHTML(null) : tileHTML(m.tile))).join('')}</span>`;
  }
  function draw() {
    const h = G; if (!h) return;
    const selT = ui.sel != null ? h.players[0].hand[ui.sel] : null;
    $('table').innerHTML = h.players.map((p, i) => {
      const last = h.last && h.last.seat === i && h.phase === 'play' ? p.discards.length - 1 : -1;
      return `<div class="pl p${i} ${h.turn === i && h.phase === 'play' && !p.hu ? 'on' : ''} ${p.hu ? 'out' : ''}">
        <div class="who">${seal(sess.seats[i])}<b class="n">${p.name}</b><span class="sc">${sess.totals[i] + (sess.hand ? p.delta : 0)}</span>${
        h.dealer === i ? '<i class="chip z">庄</i>' : ''}${down[i] ? '<i class="chip z">代打</i>' : ''}${p.missing ? `<i class="chip">缺${SN[p.missing]}</i>` : ''}${p.hu ? `<i class="chip h">${p.hu.self ? '自摸' : '胡'}${tileName(p.hu.tile)}</i>` : ''}</div>
        ${i ? `<div class="hold"><div class="row backs">${tileHTML(null).repeat(p.hand.length)}</div>${p.melds.length ? `<div class="row melds">${p.melds.map(meld).join('')}</div>` : ''}</div>` : ''}
        <div class="row river">${p.discards.map((t, j) => tileHTML(t, j === last && t === h.last.tile ? 'hot' : t === selT ? 'same' : '')).join('')}</div></div>`;
    }).join('') + `<div class="mid"><div class="n">${h.wall ? h.wall.length : ''}</div><small>张未摸</small>${h.phase === 'play' ? `<div class="arrow" style="transform:rotate(${[180, 90, 0, 270][h.turn]}deg)"></div>` : ''}${
      h.last && h.phase === 'play' ? tileHTML(h.last.tile) : ''}<small class="rn">第 ${sess.handNo - (sess.hand ? 0 : 1)} 局</small></div>`;
    drawMine();
  }
  function drawMine() {
    const h = G, p = h.players[0], ask = ui.ask;
    let di = -1; // 刚摸的那张放最右
    const order = p.hand.map((_, i) => i);
    if (h.turn === 0 && h.drawn != null && h.phase === 'play') { di = p.hand.lastIndexOf(h.drawn); order.splice(order.indexOf(di), 1); order.push(di); }
    if (p.missing) order.sort((a, b) => (a === di) - (b === di) || (suitOf(p.hand[a]) === p.missing) - (suitOf(p.hand[b]) === p.missing) || a - b);
    const got = (ui.got || []).slice();
    const can = i => ask && (ask.kind === 'exchange' || (ask.kind === 'onTurn' && ask.opt.discard.includes(toStr(p.hand[i]))));
    $('hand').innerHTML = (p.melds.length ? `<div class="row melds">${p.melds.map(meld).join('')}</div>` : '') + order.map(i => {
      const t = p.hand[i], up = ui.picks ? ui.picks.includes(i) : ui.sel === i;
      const g = got.indexOf(t); if (g >= 0) got.splice(g, 1);
      return `<button data-i="${i}" class="${up ? 'up' : ''} ${i === di ? 'new' : ''} ${(ask && ask.kind === 'onTurn' && !can(i)) || p.hu ? 'off' : ''} ${g >= 0 ? 'got' : ''}" ${up ? 'aria-pressed="true"' : ''}>${tileHTML(t)}</button>`;
    }).join('');
    $('hand').querySelectorAll('button').forEach(b => b.onclick = () => tap(+b.dataset.i));
    drawBar();
  }
  const btn = (act, html, cls = '', dis = false) => `<button data-a="${act}" class="${cls}" ${dis ? 'disabled' : ''}>${html}</button>`;
  function drawBar() {
    const h = G, p = h.players[0], ask = ui.ask; let msg = '', acts = '';
    if (!ask) {
      if (p.hu) msg = `你胡了 ${tileHTML(p.hu.tile)} ${esc(p.hu.names.join(' '))}，看他们打完`;
      else if (h.phase === 'play') msg = (p.hand.length % 3 === 1 && waitText(p.hand)) || (h.turn === 0 ? '' : `等${h.players[h.turn].name}`);
      else msg = h.phase === 'end' ? '' : '等其他三家';
    } else if (ask.kind === 'exchange') {
      msg = `${esc(ui.msg || '')}<br>选三张同花色`; acts = btn('swap', '换这三张', 'yes', ui.picks.length !== 3);
    } else if (ask.kind === 'chooseMissing') {
      const n = s => p.hand.filter(t => suitOf(t) === s).length;
      msg = '黄色是换来的。缺哪门？'; acts = MJ.SUITS.map(s => btn('miss-' + s, `${SN[s]}<small>${n(s)}张</small>`, s === ui.hint ? 'yes' : '')).join('');
    } else if (ask.kind === 'onTurn') {
      if (ui.sel != null) {
        const rest = p.hand.slice(); rest.splice(ui.sel, 1);
        msg = waitText(rest) || '再点一下这张就打出';
        acts = btn('cut', '打出', 'yes');
      } else msg = ask.opt.canHu ? '能胡了！' : h.players[0].missing && p.hand.some(t => suitOf(t) === p.missing) ? `先打掉${SN[p.missing]}` : '该你出牌';
      acts = ask.opt.gang.map(g => btn('gang-' + g, '杠' + tileHTML(toInt(g)))).join('') + (ask.opt.canHu ? btn('hu', '胡', 'hu') : '') + acts;
    } else {
      msg = `${h.players[h.last.seat].name} ${ask.rob ? '要杠' : '打了'}${tileHTML(h.last.tile)}`;
      acts = btn('pass', '过') + (ask.opt.includes('peng') ? btn('peng', '碰', 'yes') : '') + (ask.opt.includes('gang') ? btn('gang', '杠', 'yes') : '') + (ask.opt.includes('hu') ? btn('hu', '胡', 'hu') : '');
    }
    $('bar').innerHTML = `<div class="msg">${msg}</div>${acts ? `<div class="acts">${acts}</div>` : ''}`;
    $('bar').querySelectorAll('button').forEach(b => b.onclick = () => act(b.dataset.a));
  }
  function human(kind, view, opt) {
    return new Promise(ok => {
      ui.ask = { kind, opt, rob: kind === 'onReact' && G.robbing };
      ui.sel = null; ui.picks = null;
      if (kind === 'exchange') {
        const want = MJ.Basic.exchange(view).map(toInt), hand = G.players[0].hand; ui.picks = [];
        want.forEach(t => ui.picks.push(hand.findIndex((x, i) => x === t && !ui.picks.includes(i))));
      }
      if (kind === 'chooseMissing') ui.hint = MJ.Basic.chooseMissing(view);
      ui.answer = a => { ui.ask = null; ui.picks = null; ui.sel = null; ui.answer = null; ok(a); if (G) drawMine(); };
      draw();
    });
  }
  function tap(i) {
    const ask = ui.ask, hand = G.players[0].hand; if (!ask) return;
    if (ask.kind === 'exchange') {
      if (ui.picks.includes(i)) ui.picks = ui.picks.filter(x => x !== i);
      else {
        const s = suitOf(hand[i]);
        if (hand.filter(t => suitOf(t) === s).length < 3) { ui.msg = '这门不够三张'; return drawBar(); }
        if (ui.picks.length && suitOf(hand[ui.picks[0]]) !== s) ui.picks = [];
        if (ui.picks.length === 3) ui.picks.shift();
        ui.picks.push(i);
      }
      return drawMine();
    }
    if (ask.kind !== 'onTurn' || !ask.opt.discard.includes(toStr(hand[i]))) return;
    if (ui.sel === i) return act('cut');
    ui.sel = i; draw();
  }
  function act(a) {
    const f = ui.answer; if (!f) return;
    const hand = G.players[0].hand, kind = ui.ask.kind;
    if (a === 'swap') return f(ui.picks.map(i => toStr(hand[i])));
    if (a.startsWith('miss-')) return f(a.slice(5));
    if (a === 'cut') return f({ action: 'discard', tile: toStr(hand[ui.sel]) });
    if (a.startsWith('gang-')) return f({ action: 'gang', tile: a.slice(5) });
    if (a === 'hu') return f(kind === 'onTurn' ? { action: 'hu' } : 'hu');
    f(a);
  }

  // ---------- 结算 ----------
  const nm = i => WHO[sess.seats[i]].n;
  function ledger(h) {
    return h.ledger.length ? `<table class="led">${h.ledger.map(l => `<tr><td>${nm(l.from)} 付给 ${nm(l.to)}<br><span class="note">${esc(l.why)}</span></td><td>${l.amt} 分</td></tr>`).join('')}</table>` : '<p class="note">还没有人付过分。</p>';
  }
  function openLog() {
    if (!G) return;
    const h = sess.hand && sess.hand.hash;
    sheet('这一局的流水', ledger(G) + down.map((m, i) => (m ? `<p class="note bad">${nm(i)} 的程序没跑起来，由普通电脑代打：${esc(m)}</p>` : '')).join('') + (h ? `<p class="note">本局指纹 ${h}<br>发牌前就定好的。打完在“复盘”里公开种子，可以核对中途没换过牌。</p>` : ''));
  }

  // ---------- 复盘 ----------
  async function openReplay(n) {
    if (!hist.length) return sheet('复盘', '<p>还没有打完的牌局。打完一局就能在这里一步步看四家的牌。</p>');
    const rec = hist[n = Math.max(0, Math.min(n, hist.length - 1))], who = rec.seats.map(k => WHO[k].n);
    const res = await Replay.run(rec, who), S = res.steps;
    sheet('复盘', `<select id="rpSel" aria-label="选牌局">${hist.map((x, i) => `<option value="${i}" ${i === n ? 'selected' : ''}>${RULE[x.rule]} 第 ${x.no} 局，你 ${x.deltas[0] > 0 ? '+' : ''}${x.deltas[0]} 分，${new Date(x.at).toLocaleString('zh-CN', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })}</option>`).join('')}</select>
      ${S.length ? `<div class="rp"><p id="rpText" aria-live="polite"></p><div class="ctl"><button class="btn" id="rpPrev">上一步</button><input type="range" id="rpAt" min="0" max="${S.length - 1}" value="0" aria-label="进度"><button class="btn main" id="rpNext">下一步</button></div></div><div id="rpBoard"></div>` : ''}
      <h3>核对这一局</h3><p id="rpCheck" class="note ${res.ok ? 'ok' : 'bad'}">${esc(res.say)}</p>
      <table class="led chk">${[['wall', '开局'], ['acts', '操作'], ['score', '得分'], ['who', '选手']].map(([k, t]) => { const c = res.checks[k]; return `<tr><td><b>${t}</b><br><span class="note">${esc(c.say)}</span></td><td class="${c.ok ? 'ok' : c.ok === false ? 'bad' : ''}">${c.ok ? '通过' : c.ok === false ? '不通过' : '没法查'}</td></tr>`; }).join('')}</table>
      <p class="note">种子 ${rec.seed}${rec.salt ? `，盐 ${rec.salt}<br>指纹 ${rec.hash}` : ''}</p>
      <div class="acts2"><button class="btn" id="rpCopy">复制对局记录</button></div><p class="note">记录可以发给别的 AI，用仓库里的 test/verify.js 独立复算。</p>
      ${res.wall ? `<h3>整副牌的顺序</h3><p class="note">前 53 张是发牌：从庄家起每家 13 张，庄家再拿 1 张。后面从左到右依次摸。</p><div class="row wall">${res.wall.map((t, i) => (i === 53 ? '<span class="cut"></span>' : '') + tileHTML(t)).join('')}</div>` : ''}`, G && !$('game').hidden && !sess.hand ? () => bye() : null);
    $('rpSel').onchange = e => openReplay(+e.target.value);
    $('rpCopy').onclick = async e => { const t = JSON.stringify(rec); try { await navigator.clipboard.writeText(t); e.target.textContent = '已复制'; } catch { const a = document.createElement('textarea'); a.value = t; a.readOnly = true; e.target.after(a); a.select(); } };
    if (!S.length) return;
    let at = 0;
    const go = x => {
      at = Math.max(0, Math.min(S.length - 1, x)); const s = S[at];
      $('rpAt').value = at; $('rpText').textContent = `${at + 1}/${S.length}　${s.text}`; $('rpPrev').disabled = !at; $('rpNext').disabled = at === S.length - 1;
      $('rpBoard').innerHTML = s.players.map((p, i) => `<div class="res ${s.seat === i ? 'now' : ''}"><div class="line">${seal(rec.seats[i])}<b>${who[i]}</b>${rec.dealer === i ? '<i class="chip z">庄</i>' : ''}${p.missing ? `<i class="chip">缺${SN[p.missing]}</i>` : ''}<span class="d ${p.delta > 0 ? 'up' : p.delta < 0 ? 'dn' : ''}">${p.delta > 0 ? '+' : ''}${p.delta}</span></div>
        <div class="row">${p.melds.map(m => tileHTML(m.tile).repeat(m.type === 'peng' ? 3 : 4) + '<span class="gap"></span>').join('')}${p.hand.map((t, j) => tileHTML(t, s.seat === i && s.drew === t && p.hand[j + 1] !== t ? 'hit' : '')).join('')}${p.huTile != null ? '<span class="gap"></span>' + tileHTML(p.huTile, 'hit') : ''}</div>
        <div class="row riv">${p.discards.map(t => tileHTML(t)).join('')}</div></div>`).join('');
    };
    $('rpPrev').onclick = () => go(at - 1); $('rpNext').onclick = () => go(at + 1); $('rpAt').oninput = e => go(+e.target.value); go(0);
  }
  const bye = () => { $('bar').innerHTML = `<div class="msg">这局打完了</div><div class="acts">${btn('n', '再来一局', 'yes')}</div>`; $('bar').querySelector('button').onclick = playHand; };
  function endSheet(h, r) {
    const rows = [0, 1, 2, 3].sort((a, b) => r.deltas[b] - r.deltas[a]).map(i => {
      const p = h.players[i], d = r.deltas[i];
      const say = p.hu ? `${p.hu.names.join(' ')}${p.hu.fan != null ? `，${p.hu.fan} 番 ${p.hu.pts} 分` : `，每家 ${p.hu.pts} 分`}` : p.end ? p.end + (p.waits && p.waits.length && p.end === '有叫' ? '，听 ' + p.waits.map(tileName).join('、') : '') : '没胡';
      return `<div class="res"><div class="line">${seal(sess.seats[i])}<div><b>${nm(i)}</b><div class="note">${esc(say)}</div></div><span class="d ${d > 0 ? 'up' : d < 0 ? 'dn' : ''}">${d > 0 ? '+' : ''}${d}</span><small>共 ${sess.totals[i]}</small></div>
        <div class="row">${p.melds.map(m => tileHTML(m.tile).repeat(m.type === 'peng' ? 3 : 4) + '<span class="gap"></span>').join('')}${p.hand.map(t => tileHTML(t)).join('')}${p.hu ? '<span class="gap"></span>' + tileHTML(p.hu.tile, 'hot') : ''}</div></div>`;
    }).join('');
    const c = h.codes, me = r.deltas[0];
    sheet(`${r.reason}，你${me > 0 ? '赢 ' + me : me < 0 ? '输 ' + -me : '不输不赢'}${me ? ' 分' : ''}`, `
      ${c ? `<div class="codes"><p>手里${c.has ? '有' : '没有'}红中，${c.tiles.length < (c.has ? 4 : 6) ? `该抓 ${c.has ? 4 : 6} 个码，牌墙只剩 ${c.tiles.length} 张` : `抓 ${c.tiles.length} 个码`}，中 ${c.n} 个</p><div class="row">${c.tiles.map(t => tileHTML(t, t !== HZ && [0, 4, 8].includes(t % 9) ? 'hit' : '')).join('')}</div></div>` : ''}
      <div class="acts2"><button class="btn main" id="next">再来一局</button><button class="btn" id="toReplay">复盘</button><button class="btn" id="home2">回首页</button></div>${rows}<h3>流水</h3>${ledger(h)}`,
      () => { if (G === h) bye(); });
    $('toReplay').onclick = () => { onClose = null; openReplay(0); };
    $('next').onclick = () => { onClose = null; closeSheet(); playHand(); };
    $('home2').onclick = () => { onClose = null; closeSheet(); $('quit').click(); };
  }

  // 页面被系统收掉或更新后，自动回到刚才那一桌
  let back = false; try { back = sessionStorage.getItem('hzcm-in') === '1'; } catch { }
  drawHome();
  if (back && sess) playHand();
})();
