// 复盘和复算：同一个种子 + 同样的每一步选择，裁判必然得出同样的一局
(function (root) {
  const E = typeof module !== 'undefined' && module.exports ? require('./engine.js') : root.MJ;
  const NUM = '一二三四五六七八九', nm = t => (t === 27 ? '红中' : NUM[t % 9] + '万条筒'[(t / 9) | 0]);
  const hex = b => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');
  const cr = root.crypto || globalThis.crypto;
  const salt = () => { try { return hex(cr.getRandomValues(new Uint8Array(16))); } catch { return ''; } };
  const sha = async t => { try { return hex(await cr.subtle.digest('SHA-256', new TextEncoder().encode(t))); } catch { return ''; } };
  // 开局承诺：发牌前就把这一局的所有前提定死。r.codes 是四个座位各自程序原文的 SHA-256
  // 旧记录（没有 f）只承诺了“种子:盐”
  // f=3 比 f=2 多记了中途更换后的代码指纹
  const hash = r => !r.salt ? Promise.resolve('') : r.f
    ? sha(JSON.stringify(['hzcm-' + r.f, r.v, r.rule, r.dealer, !!r.haidi, r.seats, r.codes, E.shuffled(r.rule, r.seed).join(' '), r.seed, r.salt]))
    : sha(`${r.seed}:${r.salt}`);

  const plain = o => !!o && typeof o === 'object' && !Array.isArray(o);
  const has = (o, k) => Object.prototype.hasOwnProperty.call(o, k), same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const HEX = /^[0-9a-f]{64}$/, PC = /^pc[1-3]$/, AI = ['claude', 'codex', 'gemini', 'deepseek'];
  // 座位和它登记的代码要配套：人是 human，普通电脑是 basic，AI 是 64 位指纹（环境算不了时留空）
  const fits = (seat, code) => seat === 'me' ? code === 'human' : PC.test(seat) ? code === 'basic' : AI.includes(seat) && (code === '' || (typeof code === 'string' && HEX.test(code)));

  // 一条来源记录：谁、哪种操作、是不是代打、是不是中途换的代码。返回毛病，没毛病返回 ''
  function sourceBad(rec, s, d) {
    if (!plain(s)) return '缺来源';
    const extra = Object.keys(s).find(k => !['seat', 'kind', 'by', 'sub', 'why', 'swap', 'code'].includes(k));
    if (extra) return `有不认识的字段 ${extra.slice(0, 20)}`;
    if (s.seat !== d.seat || s.kind !== d.kind) return '座位或操作种类对不上';
    if (typeof s.by !== 'string') return '出牌人格式不对';
    if (has(s, 'sub') && s.sub !== true) return '代打标记格式不对';
    if (has(s, 'swap') && s.swap !== true) return '换代码标记格式不对';
    if (s.sub ? typeof s.why !== 'string' || !s.why || s.why.length > 160 : has(s, 'why')) return '代打原因不对';
    const seat = rec.seats[d.seat];
    if (has(s, 'code') && !s.swap) return '没换代码却另记了代码指纹';
    if (s.swap) {
      if (!AI.includes(seat)) return '这个座位没有代码可换';
      if (rec.f === 3 && !has(s, 'code')) return '换了代码却没记新指纹';
      if (has(s, 'code') && s.code !== 'basic' && !(typeof s.code === 'string' && HEX.test(s.code))) return '新代码的指纹格式不对';
      if (s.code === rec.codes[d.seat]) return '说换了代码，指纹却和开局一样';
    }
    if (s.sub) return s.by === 'basic' ? '' : '代打的不是普通电脑';
    if (s.swap && (s.code === 'basic' || !has(s, 'code')) && PC.test(s.by)) return '';
    return s.by === seat && s.code !== 'basic' ? '' : '出牌人和座位对不上';
  }

  function malformed(r) {
    if (!plain(r)) return '不是一条对局记录';
    if (r.rule !== 'sichuan' && r.rule !== 'hongzhong') return '规则字段不对';
    if (!Number.isInteger(r.seed) || r.seed < 0 || r.seed >= 2 ** 32) return '种子不对';
    if (!Number.isInteger(r.dealer) || r.dealer < 0 || r.dealer > 3) return '庄家不对';
    if (!Array.isArray(r.seats) || r.seats.length !== 4 || !r.seats.every(x => typeof x === 'string')) return '座位不对';
    if (!plain(r.answers)) return '操作记录不对';
    if (!Array.isArray(r.deltas) || r.deltas.length !== 4 || !r.deltas.every(Number.isInteger)) return '得分不对';
    if (r.f != null && r.f !== 2 && r.f !== 3) return '不认识的记录格式';
    if (r.f && (!Array.isArray(r.codes) || r.codes.length !== 4 || !plain(r.src))) return '缺代码指纹或决策来源';
    if (r.f && (r.seats[0] !== 'me' || r.seats.lastIndexOf('me') !== 0 || !r.seats.every((k, i) => fits(k, r.codes[i])))) return '座位和登记的代码指纹不配套';
    return '';
  }

  // 四件事分开查，各说各的。ok 为 true / false / null（没法查）
  // wall 开局：牌墙和开局登记有没有被改过    acts 操作：每一步合不合规、有没有多有没有少
  // score 得分：重算的分对不对                who  选手：从头到尾是不是开局登记的程序在打，代打是不是真由普通电脑打的
  async function run(rec, who) {
    const steps = [], subs = [], checks = { wall: { ok: null, say: '没查' }, acts: { ok: null, say: '没查' }, score: { ok: null, say: '没查' }, who: { ok: null, say: '没查' } };
    const swaps = [], wrong = []; let wall = null, notes = [], count = 0;
    const out = say => ({ ok: checks.wall.ok !== false && checks.acts.ok === true && checks.score.ok === true && checks.who.ok !== false, say, checks, steps, wall, subs, swaps });
    const bad = malformed(rec);
    if (bad) { checks.acts = { ok: false, say: bad }; return out('记录格式不对：' + bad); }
    if (rec.v !== E.VERSION) return out('这局是旧版裁判打的，规则后来修过，不能用新版复算。');
    who = who || rec.seats;
    wall = E.shuffled(rec.rule, rec.seed);

    if (!rec.hash) checks.wall = { ok: null, say: '这局没有开局指纹' };
    else {
      const now = await hash(rec);
      checks.wall = !now ? { ok: null, say: '这个环境算不了指纹' } : now !== rec.hash ? { ok: false, say: '和开局指纹对不上，牌墙、规则、庄家、座位或登记的代码被改过' }
        : { ok: true, say: rec.f ? '和开局指纹一致：牌墙、规则、庄家、座位和开局登记没被改过' : '种子和开局指纹一致（旧格式，只管种子）' };
    }

    const h = new E.Hand({
      rule: rec.rule, seed: rec.seed, dealer: rec.dealer, haidi: !!rec.haidi, names: who, replay: rec.answers, strict: true, agents: [],
      onReplay: (id, d) => {
        count++;
        if (!rec.f) return;
        const s = has(rec.src, id) ? rec.src[id] : null, bad = sourceBad(rec, s, d), no = `第 ${id + 1} 个操作`;
        if (bad) return void wrong.push(`${no}${bad}`);
        if (s.swap) {
          const code = s.code || '', last = swaps.filter(x => x.seat === d.seat).pop();
          if (!last || last.code !== code) { swaps.push({ id, seat: d.seat, code }); notes.push(`${who[d.seat]}从这步起换了程序`); }
        }
        if (s.sub) { subs.push({ id, seat: d.seat, kind: d.kind, why: s.why }); notes.push(`${who[d.seat]}这步由普通电脑代打：${s.why}`); }
        // 普通电脑没有随机，同一处境必然打同一张，所以能重算
        if ((s.sub || PC.test(s.by)) && !same(d.basic(), d.answer)) wrong.push(`${no}记的是普通电脑打的，但它不会这么打`);
      },
      onEvent: (type, d) => {
        const n = d.seat != null ? who[d.seat] : '';
        if (type === 'fault' || type === 'exchangeStart' || type === 'bugangTry') return;
        const T = {
          deal: () => `发牌，${who[h.dealer]}坐庄`,
          exchanged: () => '换三张：' + h.players.map(p => `${who[p.seat]}拿到${p.got.map(nm).join('、')}`).join('；'),
          missing: () => '定缺：' + h.players.map(p => who[p.seat] + '缺' + { w: '万', t: '条', b: '筒' }[p.missing]).join('，'),
          draw: () => `${n}摸到${nm(h.drawn)}`,
          discard: () => `${n}打出${nm(d.tile)}`,
          peng: () => `${n}碰${nm(d.tile)}`,
          gang: () => `${n}${{ angang: '暗杠', bugang: '巴杠', minggang: '点杠' }[d.kind]}${nm(d.tile)}`,
          hu: () => d.seats.map(s => who[s]).join('、') + (d.self ? '自摸' : '胡') + nm(d.tile) + (d.self ? '' : `，${who[d.from]}${d.extra === '抢杠' ? '被抢杠' : '点炮'}`),
          end: () => d.reason,
        };
        steps.push({
          text: T[type]() + (notes.length ? `（${notes.splice(0).join('；')}）` : ''), seat: d.seat != null ? d.seat : d.seats ? d.seats[0] : -1, drew: type === 'draw' ? h.drawn : null,
          players: h.players.map(p => ({ hand: p.hand.slice(), melds: p.melds.map(m => ({ ...m })), discards: p.discards.slice(), missing: p.missing, delta: p.delta, huTile: p.hu ? p.hu.tile : null })),
        });
      },
    });
    let r;
    try {
      r = await h.play();
    } catch (e) {
      if (!e.replay) throw e;
      checks.acts = { ok: false, say: e.message }; checks.score = { ok: null, say: '操作没通过，得分没法算' };
      return out('操作记录有问题：' + e.message);
    }
    checks.acts = { ok: true, say: `${count} 个操作全部合规，不多不少` };
    checks.score = same(r.deltas, rec.deltas) ? { ok: true, say: `重算一致：${r.deltas.join(' / ')}` } : { ok: false, say: `记录是 ${rec.deltas.join(' / ')}，重算是 ${r.deltas.join(' / ')}` };
    if (rec.f) {
      const extra = Object.keys(rec.src).filter(k => !has(rec.answers, k)).length;
      if (extra) wrong.push(`来源记录多出 ${extra} 条`);
      const sub = subs.length ? `${subs.length} 个操作由普通电脑代打，重算一致` : '没有代打';
      checks.who = wrong.length ? { ok: false, say: wrong.slice(0, 3).join('；') + (wrong.length > 3 ? `；一共 ${wrong.length} 处` : '') }
        : swaps.length ? { ok: false, say: swaps.map(x => `${who[x.seat]}从第 ${x.id + 1} 个操作起换了程序，${x.code === 'basic' ? '换成普通电脑' : x.code ? '新指纹 ' + x.code : '旧格式没记新指纹'}`).join('；') + `；${sub}` }
        : rec.codes.includes('') ? { ok: null, say: `这个环境算不了代码指纹，没法确认换没换过；${sub}` }
        : { ok: true, say: `没有中途换程序；${sub}` };
    } else checks.who = { ok: null, say: '旧记录没存每步是谁打的' };
    return out(checks.score.ok === false ? '得分对不上。' : checks.wall.ok === false ? '开局指纹对不上。'
      : wrong.length ? '牌和分没问题，但出牌人的记录对不上。' : swaps.length ? '牌和分没问题，但中途换过程序，不算同一批选手打完的。'
      : checks.wall.ok === null || checks.who.ok === null ? '能查的都通过，有的项目没法查。' : '四项都通过。');
  }
  const api = { salt, sha, hash, run };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.Replay = api;
})(typeof self !== 'undefined' ? self : globalThis);
