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
  const hash = r => !r.salt ? Promise.resolve('') : r.f === 2
    ? sha(JSON.stringify(['hzcm-2', r.v, r.rule, r.dealer, !!r.haidi, r.seats, r.codes, E.shuffled(r.rule, r.seed).join(' '), r.seed, r.salt]))
    : sha(`${r.seed}:${r.salt}`);

  const plain = o => !!o && typeof o === 'object' && !Array.isArray(o);
  function malformed(r) {
    if (!plain(r)) return '不是一条对局记录';
    if (r.rule !== 'sichuan' && r.rule !== 'hongzhong') return '规则字段不对';
    if (!Number.isInteger(r.seed) || r.seed < 0 || r.seed >= 2 ** 32) return '种子不对';
    if (!Number.isInteger(r.dealer) || r.dealer < 0 || r.dealer > 3) return '庄家不对';
    if (!Array.isArray(r.seats) || r.seats.length !== 4 || !r.seats.every(x => typeof x === 'string')) return '座位不对';
    if (!plain(r.answers)) return '操作记录不对';
    if (!Array.isArray(r.deltas) || r.deltas.length !== 4 || !r.deltas.every(Number.isInteger)) return '得分不对';
    if (r.f != null && r.f !== 2) return '不认识的记录格式';
    if (r.f === 2 && (!Array.isArray(r.codes) || r.codes.length !== 4 || !plain(r.src))) return '缺代码指纹或决策来源';
    return '';
  }

  // 三件事分开查：牌墙（开局承诺）、操作、得分。ok 为 true / false / null（没法查）
  async function run(rec, who) {
    const steps = [], subs = [], checks = { wall: { ok: null, say: '没查' }, acts: { ok: null, say: '没查' }, score: { ok: null, say: '没查' } };
    const swaps = new Set(); let wall = null, notes = [], count = 0;
    const out = say => ({ ok: checks.wall.ok !== false && checks.acts.ok === true && checks.score.ok === true, say, checks, steps, wall, subs });
    const bad = malformed(rec);
    if (bad) { checks.acts = { ok: false, say: bad }; return out('记录格式不对：' + bad); }
    if (rec.v !== E.VERSION) return out('这局是旧版裁判打的，规则后来修过，不能用新版复算。');
    who = who || rec.seats;
    wall = E.shuffled(rec.rule, rec.seed);

    if (!rec.hash) checks.wall = { ok: null, say: '这局没有开局指纹' };
    else {
      const now = await hash(rec);
      checks.wall = !now ? { ok: null, say: '这个环境算不了指纹' } : now !== rec.hash ? { ok: false, say: '和开局指纹对不上，牌墙、规则、庄家或座位被改过' }
        : { ok: true, say: rec.f === 2 ? '和开局指纹一致：牌墙、规则、庄家、座位和各家代码都没换过' : '种子和开局指纹一致（旧格式，只管种子）' };
    }

    const h = new E.Hand({
      rule: rec.rule, seed: rec.seed, dealer: rec.dealer, haidi: !!rec.haidi, names: who, replay: rec.answers, strict: true, agents: [],
      onReplay: (id, d) => {
        count++;
        if (rec.f !== 2) return;
        const s = Object.prototype.hasOwnProperty.call(rec.src, id) ? rec.src[id] : null;
        if (!plain(s) || s.seat !== d.seat || s.kind !== d.kind || s.by !== (s.sub ? 'basic' : s.swap ? s.by : rec.seats[d.seat]) || typeof s.by !== 'string') throw Object.assign(new Error(`第 ${id + 1} 个操作的来源记录不对`), { replay: 'source' });
        if (s.swap && !swaps.has(d.seat)) { swaps.add(d.seat); notes.push(`${who[d.seat]}从这步起中途换了代码`); }
        if (s.sub) { const x = `${who[d.seat]}这步由普通电脑代打：${s.why || '原因不明'}`; subs.push({ id, seat: d.seat, kind: d.kind, why: s.why }); notes.push(x); }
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
      if (rec.f === 2) { const x = Object.keys(rec.src).filter(k => !Object.prototype.hasOwnProperty.call(rec.answers, k)); if (x.length) throw Object.assign(new Error(`来源记录多出 ${x.length} 条`), { replay: 'source' }); }
    } catch (e) {
      if (!e.replay) throw e;
      checks.acts = { ok: false, say: e.message }; checks.score = { ok: null, say: '操作没通过，得分没法算' };
      return out('操作记录有问题：' + e.message);
    }
    checks.acts = { ok: true, say: `${count} 个操作全部合规，不多不少${rec.f === 2 ? (subs.length ? `，其中 ${subs.length} 个由普通电脑代打` : '，没有代打') : ''}${swaps.size ? `；${[...swaps].map(i => who[i]).join('、')}中途换过代码` : ''}` };
    checks.score = r.deltas.join() === rec.deltas.join() ? { ok: true, say: `重算一致：${r.deltas.join(' / ')}` } : { ok: false, say: `记录是 ${rec.deltas.join(' / ')}，重算是 ${r.deltas.join(' / ')}` };
    return out(checks.score.ok === false ? '得分对不上。' : checks.wall.ok === false ? '开局指纹对不上。' : checks.wall.ok === null ? '操作和得分没问题，牌墙没有指纹可查。' : '三项都通过。');
  }
  const api = { salt, sha, hash, run };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.Replay = api;
})(typeof self !== 'undefined' ? self : globalThis);
