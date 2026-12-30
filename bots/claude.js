// Claude 的打法：对每张能打的牌估“这手最后能值多少 × 成的机会”，挑最大的；后期再减去点炮风险。
// 和其他 AI 用同一个接口，只看得到自己的手牌和桌面。
registerBot((() => {
  const S = 'wtb', HZ = 27;
  const I = s => (s === 'hz' ? HZ : S.indexOf(s[1]) * 9 + +s[0] - 1);
  const N = t => (t === HZ ? 'hz' : (t % 9) + 1 + S[(t / 9) | 0]);
  const suit = t => (t / 9) | 0;

  // 一门花色能拆出的所有（面子，搭子，有没有将）组合，带缓存
  const memo = new Map();
  function split(c, base, onlyTriplet) {
    let key = onlyTriplet ? 1 : 0;
    for (let i = 0; i < 9; i++) key = key * 5 + c[base + i];
    let r = memo.get(key);
    if (r) return r;
    const a = c.slice(base, base + 9), set = new Set();
    const go = (i, m, d, p) => {
      while (i < 9 && !a[i]) i++;
      if (i >= 9) { set.add(m * 100 + d * 10 + p); return; }
      if (a[i] >= 3) { a[i] -= 3; go(i, m + 1, d, p); a[i] += 3; }
      if (a[i] >= 2) {
        a[i] -= 2;
        if (!p) go(i, m, d, 1);
        go(i, m, d + 1, p);
        a[i] += 2;
      }
      if (!onlyTriplet) {
        if (i < 7 && a[i + 1] && a[i + 2]) { a[i]--; a[i + 1]--; a[i + 2]--; go(i, m + 1, d, p); a[i]++; a[i + 1]++; a[i + 2]++; }
        if (i < 8 && a[i + 1]) { a[i]--; a[i + 1]--; go(i, m, d + 1, p); a[i]++; a[i + 1]++; }
        if (i < 7 && a[i + 2]) { a[i]--; a[i + 2]--; go(i, m, d + 1, p); a[i]++; a[i + 2]++; }
      }
      a[i]--; go(i, m, d, p); a[i]++;
    };
    go(0, 0, 0, 0);
    const all = [...set].map(x => [(x / 100) | 0, ((x / 10) | 0) % 10, x % 10]);
    r = all.filter(x => !all.some(y => y !== x && y[0] >= x[0] && y[1] >= x[1] && y[2] >= x[2]));
    if (memo.size > 60000) memo.clear();
    memo.set(key, r);
    return r;
  }
  // 还差几步听牌：0 听牌，-1 已胡
  function steps(c, need, jok, ban, onlyTriplet) {
    let list = [[0, 0, 0]];
    for (let s = 0; s < 3; s++) {
      if (ban[s]) continue;
      const part = split(c, s * 9, onlyTriplet), next = new Map();
      for (const x of list) for (const y of part) {
        if (x[2] && y[2]) continue;
        const z = [x[0] + y[0], x[1] + y[1], x[2] + y[2]];
        next.set(z[0] * 1000 + z[1] * 10 + z[2], z);
      }
      list = [...next.values()];
    }
    let best = 99;
    for (const [m, d, p] of list) {
      const m2 = Math.min(m, need), d2 = Math.min(d + (m - m2), need - m2);
      best = Math.min(best, 2 * (need - m2) - d2 - p);
    }
    return Math.max(-1, best - jok);
  }
  function pairSteps(c, jok, ban) {
    let p = 0;
    for (let t = 0; t < 27; t++) if (!ban[suit(t)]) p += c[t] >> 1;
    return Math.max(-1, 6 - p - jok);
  }

  // 至少来 k 张有用牌的机会（泊松近似）
  function atLeast(k, lam) {
    let p = Math.exp(-lam), sum = 0;
    for (let i = 0; i < k; i++) { sum += p; p *= lam / (i + 1); }
    return Math.max(0, 1 - sum);
  }

  function setup(v) {
    const hz = v.rule === 'hongzhong';
    const me = v.players[v.me];
    const seen = Array(28).fill(0);
    for (const p of v.players) {
      p.discards.forEach(t => seen[I(t)]++);
      p.melds.forEach(m => { seen[I(m.tile)] += m.type === 'peng' ? 3 : 4; });
    }
    const alive = v.players.filter(p => !p.hu).length;
    const melds = me.melds.map(m => ({ t: I(m.tile), n: m.type === 'peng' ? 3 : 4 }));
    return { v, hz, seen, alive, melds, miss: v.missing ? S.indexOf(v.missing) : -1, draws: v.wallLeft / alive };
  }

  // 给一手打完牌之后的牌（暗牌计数 c）估值
  function value(x, c, melds) {
    const need = 4 - melds.length, jok = x.hz ? c[HZ] : 0;
    const unseen = t => Math.max(0, 4 - x.seen[t] - c[t]);
    const total = Math.max(1, x.v.wallLeft + (x.alive - 1) * 10);
    const miss = [0, 1, 2].map(s => s === x.miss);
    const plans = [];
    const add = (fan, fn, ban, needLen) => plans.push({ fan, fn, ban, needLen });
    if (x.hz) {
      add(0, b => steps(c, need, jok, b, false), miss);
      if (!melds.length) add(0, b => pairSteps(c, jok, b), miss);
    } else {
      const roots = b => {
        let r = 0;
        for (let t = 0; t < 27; t++) {
          const n = c[t] + melds.reduce((s, m) => s + (m.t === t ? m.n : 0), 0);
          if (n === 4 && !b[suit(t)]) r++;
        }
        return r;
      };
      const bans = [[miss, 0]];
      for (let s = 0; s < 3; s++) {
        if (s === x.miss || melds.some(m => suit(m.t) !== s)) continue;
        bans.push([[0, 1, 2].map(k => k !== s), 2]);
      }
      for (const [b, q] of bans) {
        const r = roots(b);
        add(q + r, k => steps(c, need, 0, k, false), b);
        add(q + r + (need === 0 ? 2 : 1), k => steps(c, need, 0, k, true), b);
        if (!melds.length) add(q + r + 2, k => pairSteps(c, 0, k), b);
      }
    }
    let best = 0, sum = 0;
    for (const p of plans) {
      const sh = p.fn(p.ban);
      if (sh > 6) continue;
      let good = 0, kinds = 0;
      for (let t = 0; t < 27; t++) {
        const u = unseen(t);
        if (!u || p.ban[suit(t)]) continue;
        c[t]++;
        if (p.fn(p.ban) < sh) { good += u; kinds++; }
        c[t]--;
      }
      if (x.hz) good += Math.max(0, 4 - x.seen[HZ] - c[HZ]);
      if (!good) good = 0.2;
      // 听牌后别家打出来也能胡（川麻），所以机会更大
      const ready = x.hz ? 1 : 1 + 0.75 * (x.alive - 1);
      let inv = 1 / (good * (sh === 0 ? ready : 1.25));
      for (let k = sh - 1; k >= 0; k--) inv += 1 / (k === 0 ? 5.5 * ready : 10 + 6 * k);
      const rate = (sh + 1) / inv / total;
      const prob = atLeast(sh + 1, x.draws * (x.hz ? 1 : 0.3) * rate); // 0.3：川麻里别家也在抢着胡，机会要打折（自对打调出来的）
      const gain = x.hz ? 3 : 1.8 ** p.fan + 0.6;
      const ev = gain * prob * (1 + 0.004 * kinds);
      sum += ev; if (ev > best) best = ev;
    }
    // 听着牌还能躲查叫，所以离听牌越近越值
    let safe = 0;
    if (!x.hz) { const sh = steps(c, need, 0, miss, false); safe = 4 * atLeast(Math.max(0, sh), x.draws * 0.28); }
    return best + 0.25 * (sum - best) + safe;
  }

  // 打这张被胡的风险 × 大概要赔多少
  function danger(x, t) {
    if (x.hz || t === HZ) return 0;
    let d = 0;
    const s = suit(t), left = 4 - x.seen[t];
    for (const p of x.v.players) {
      if (p.seat === x.v.me || p.hu || p.missing === S[s]) continue;
      const turns = p.discards.length + p.melds.length;
      const readyP = Math.min(0.75, Math.max(0, (turns - 4) * 0.05) + p.melds.length * 0.1);
      const cut = p.discards.slice(-4).includes(N(t)) ? 0.25 : 1;
      const v = t % 9, mid = v >= 2 && v <= 6 ? 1.25 : v === 0 || v === 8 ? 0.7 : 1;
      const suits = new Set(p.melds.map(m => m.tile[1]));
      const flush = p.melds.length >= 2 && suits.size === 1 && !p.discards.slice(-6).some(k => suits.has(k[1]));
      const cost = flush && suits.has(S[s]) ? 7 : 2.6;
      d += readyP * 0.1 * cut * mid * cost * (left <= 1 ? 0.5 : 1);
    }
    return d;
  }

  function bestDiscard(x, hand, melds, legal) {
    const c = Array(28).fill(0);
    hand.forEach(t => c[t]++);
    let best = null;
    for (const t of legal) {
      if (t === HZ && legal.length > 1) continue;
      c[t]--; x.seen[t]++;
      const s = value(x, c, melds) - 0.5 * danger(x, t) - (c[t] ? 0.001 : 0);
      x.seen[t]--; c[t]++;
      if (!best || s > best.s) best = { t, s };
    }
    return best;
  }
  const legalOf = (x, hand) => {
    const u = [...new Set(hand)], m = u.filter(t => suit(t) === x.miss);
    return m.length ? m : u;
  };

  return {
    name: 'Claude',
    exchange(v) {
      const hand = v.hand.map(I), g = [0, 1, 2].map(s => hand.filter(t => suit(t) === s));
      const worth = a => {
        const c = Array(27).fill(0); a.forEach(t => c[t]++);
        let w = a.length * 1.2;
        for (let t = 0; t < 27; t++) { if (c[t] >= 2) w += c[t] * 1.6; if (c[t] && c[t + 1] && t % 9 < 8) w += 1; }
        return w;
      };
      const pick = g.filter(a => a.length >= 3).sort((a, b) => worth(a) - worth(b))[0];
      const c = Array(28).fill(0); pick.forEach(t => c[t]++);
      const keep = t => (c[t] - 1) * 5 + (t % 9 < 8 && c[t + 1] ? 3 : 0) + (t % 9 > 0 && c[t - 1] ? 3 : 0) - Math.abs(4 - (t % 9)) * 0.3;
      return pick.sort((a, b) => keep(a) - keep(b)).slice(0, 3).map(N);
    },
    chooseMissing(v) {
      const hand = v.hand.map(I);
      let best = null;
      for (let s = 0; s < 3; s++) {
        const x = setup({ ...v, missing: S[s] });
        const c = Array(28).fill(0);
        hand.forEach(t => { if (suit(t) !== s) c[t]++; });
        const n = hand.filter(t => suit(t) === s).length;
        const w = value(x, c, []) - n * 0.35;
        if (!best || w > best.w) best = { s, w };
      }
      return S[best.s];
    },
    onTurn(v, o) {
      if (o.canHu) return { action: 'hu' };
      const x = setup(v), hand = v.hand.map(I);
      const cut = bestDiscard(x, hand, x.melds, o.discard.map(I));
      let act = { action: 'discard', tile: N(cut.t) }, top = cut.s;
      for (const g of o.gang) {
        const t = I(g), n = hand.filter(k => k === t).length;
        const rest = hand.filter(k => k !== t);
        const melds = n === 4 ? [...x.melds, { t, n: 4 }] : x.melds.map(m => (m.t === t ? { t, n: 4 } : m));
        const c = Array(28).fill(0); rest.forEach(k => c[k]++);
        x.seen[t] += n;
        const s = value(x, c, melds) + (n === 4 ? 2 : 1) * (x.alive - 1) * 0.8 + 0.3;
        x.seen[t] -= n;
        if (s > top) { top = s; act = { action: 'gang', tile: g }; }
      }
      return act;
    },
    onReact(v, o) {
      if (o.includes('hu')) return 'hu';
      const x = setup(v), hand = v.hand.map(I), t = I(v.lastDiscard.tile);
      const c = Array(28).fill(0); hand.forEach(k => c[k]++);
      let top = value(x, c, x.melds) + 0.05, act = 'pass';
      if (o.includes('peng')) {
        const rest = hand.slice(); for (let i = 0; i < 2; i++) rest.splice(rest.indexOf(t), 1);
        x.seen[t] += 2;
        const b = bestDiscard(x, rest, [...x.melds, { t, n: 3 }], legalOf(x, rest));
        x.seen[t] -= 2;
        if (b && b.s > top) { top = b.s; act = 'peng'; }
      }
      if (o.includes('gang')) {
        const rest = hand.filter(k => k !== t), r = Array(28).fill(0); rest.forEach(k => r[k]++);
        x.seen[t] += 3;
        const s = value(x, r, [...x.melds, { t, n: 4 }]) + 1.8 + 0.3;
        x.seen[t] -= 3;
        if (s > top) { top = s; act = 'gang'; }
      }
      return act;
    },
  };
})());
