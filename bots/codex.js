// Codex · 听潮   |   川麻血战 / 红中麻将
// 每次决策独立建表。牌种 0..26 为万、条、筒，27 为红中。
(() => {
  "use strict";
  const suits = "wtb", types = Array.from({length: 27}, (_, i) => 1 + i % 9 + suits[i / 9 | 0]);
  types.push("hz");
  const id = t => types.indexOf(t), suit = i => i / 9 | 0;
  const unit = types.map((_, i) => 5 ** (i % 9));
  const unique = a => [...new Set(a)];
  const counts = a => {
    const c = new Int8Array(28);
    for (const t of a) c[id(t)]++;
    return c;
  };

  function table(state) {
    const sc = state.rule === "sichuan", ban = sc ? suits.indexOf(state.missing || "-") : -1;
    const wall = state.wallLeft ?? 52, players = state.players || [];
    const self = players[state.me] || {melds: []}, open = self.melds || [];
    const opponents = players.filter((p, i) => i !== state.me && !p.hu);
    const hand = counts(state.hand), seen = hand.slice();
    const indicator = state.lastDiscard;
    for (const p of players) {
      for (const tile of p.discards) seen[id(tile)]++;
      for (const m of p.melds) seen[id(m.tile)] += m.type === "peng" ? 3 : 4;
    }
    // 一炮多响只算一张。胡牌来源不明时对同牌仅扣一次。
    const won = new Set(players.filter(p => p.hu && p.huTile).map(p => p.huTile));
    for (const t of won) seen[id(t)]++;
    const live = Array.from(seen, n => Math.max(0, 4 - n));
    const pool = [];
    for (let i = 0; i < (sc ? 27 : 28); i++) if (suit(i) !== ban && live[i]) pool.push(i);

    // 五进制编码单色。表格 [2*m+p] 表示能放进 m 副面子和 p 对将的最多牌数。
    // 对首张枚举舍弃、单张、对子、刻子、搭子和顺子，红中最后统一补空位。
    const memo = new Map([[0, new Uint8Array(10)]]);
    function profile(key) {
      let out = memo.get(key);
      if (out) return out;
      let n = key, u = 1, r = 0;
      while (n % 5 === 0) { n /= 5; u *= 5; r++; }
      const a = key - u, one = profile(a);
      out = one.slice();
      function add(rest, size, eyes) {
        const sub = profile(rest);
        for (let j = 2; j < 10; j++) out[j] = Math.max(out[j], sub[j-2] + size);
        if (eyes) for (let j = 1; j < 10; j += 2) out[j] = Math.max(out[j], sub[j-1] + size);
      }
      add(a, 1, true);
      if (n % 5 >= 2) add(a - u, 2, true);
      if (n % 5 >= 3) add(a - 2*u, 3, false);
      const near = r < 8 && (n / 5 | 0) % 5, far = r < 7 && (n / 25 | 0) % 5;
      if (near) add(a - 5*u, 2, false);
      if (far) add(a - 25*u, 2, false);
      if (near && far) add(a - 30*u, 3, false);
      memo.set(key, out);
      return out;
    }
    // 牌姿保留牌数和对子数，试摸和试打只需更新一种花色。
    function build(c, omit = ban) {
      const h = {c: c.slice(), key: [0,0,0], pairs: 0, total: 0, omit};
      for (let i = 0; i < 27; i++) if (suit(i) !== omit) {
        h.key[suit(i)] += c[i]*unit[i];
        h.pairs += c[i] >> 1;
        h.total += c[i];
      }
      return h;
    }
    function change(h, i, d) {
      const before = h.c[i];
      h.c[i] += d;
      if (i === 27 || suit(i) === h.omit) return;
      h.key[suit(i)] += d*unit[i];
      h.pairs += (h.c[i] >> 1) - (before >> 1);
      h.total += d;
    }
    function seven(h) {
      return 13 - Math.min(h.total, 7 + h.pairs) - h.c[27];
    }
    const joins = new Map();
    function distance(h, k) {
      let [a,b,c] = h.key;
      if (a > b) [a,b] = [b,a];
      if (b > c) [b,c] = [c,b];
      if (a > b) [a,b] = [b,a];
      const z = profile(c);
      let x = profile(b);
      if (a) {
        const key = a*1953125 + b;
        let xy = joins.get(key);
        if (!xy) {
          const y = profile(a);
          xy = new Uint8Array(10);
          for (let j = 0; j <= 8; j += 2) for (let i = 0; i <= j; i += 2) {
            xy[j] = Math.max(xy[j], x[i]+y[j-i]);
            xy[j+1] = Math.max(xy[j+1], x[i+1]+y[j-i], x[i]+y[j-i+1]);
          }
          joins.set(key, xy);
        }
        x = xy;
      }
      let best = 0;
      for (let i = 0, j = 2*k; i <= 2*k; i += 2, j -= 2)
        best = Math.max(best, x[i]+z[j+1], x[i+1]+z[j]);
      const standard = 3*k + 1 - best - h.c[27];
      return k === 4 ? Math.min(standard, seven(h)) : standard;
    }

    // 开局将三种定缺都试一遍。对换牌后的牌姿另给清一色和七对保留价值。
    function opening(c, omit) {
      const h = build(c, omit), sh = distance(h, 4);
      let n = 0, rich = 0, loose = 0;
      for (let s = 0; s < 3; s++) if (s !== omit) {
        let size = 0;
        for (let i = 9*s; i < 9*s+9; i++) {
          size += c[i];
          if (c[i] === 1 && !(i%9 && c[i-1]) && !(i%9 < 8 && c[i+1])) loose++;
          if (c[i] >= 3) n++;
        }
        rich = Math.max(rich, size);
      }
      return -12*sh + 1.45*h.total + 0.8*n + 1.5*Math.max(0,h.pairs-2)
        + 2.6*Math.max(0,rich-7) - 0.65*loose;
    }
    function missing() {
      let best = -Infinity, result = "w";
      for (let s = 0; s < 3; s++) {
        const h = build(hand, s), base = distance(h,4);
        let outs = 0;
        for (let i = 0; i < 27; i++) if (suit(i) !== s && live[i]) {
          change(h,i,1);
          if (distance(h,4) < base) outs += live[i];
          change(h,i,-1);
        }
        const value = opening(hand,s) + 0.21*outs;
        if (value > best) { best = value; result = suits[s]; }
      }
      return result;
    }
    function exchange() {
      let best = -Infinity, result;
      const c = hand.slice();
      for (let s = 0; s < 3; s++) {
        const a = state.hand.map(id).filter(i => suit(i) === s);
        for (let i = 0; i < a.length; i++) for (let j = i+1; j < a.length; j++)
          for (let k = j+1; k < a.length; k++) {
            const pack = [a[i],a[j],a[k]];
            for (const t of pack) c[t]--;
            const retain = Math.max(opening(c,0),opening(c,1),opening(c,2));
            const spread = pack[2]-pack[0];
            const gift = 2.6*(3-new Set(pack).size) + (spread <= 2 ? 3 : 0)
              + pack.reduce((x,t) => x + 0.31*(4-Math.abs(t%9-4)), 0);
            const value = retain + 0.42*opening(c,-1) - gift;
            if (value > best) { best = value; result = pack.map(t => types[t]); }
            for (const t of pack) c[t]++;
          }
      }
      return result;
    }

    function context(melds) {
      const locked = new Int8Array(27), sizes = [0,0,0];
      for (const m of melds) {
        const i = id(m.tile);
        locked[i] = m.type === "peng" ? 3 : 4;
        sizes[suit(i)] += 3;
      }
      return {locked, sizes, k: 4-melds.length};
    }
    function points(h, ctx) {
      const size = ctx.sizes.slice();
      let roots = 0, singles = 0, eyes = 0, triples = 0;
      for (let i = 0; i < 27; i++) {
        const n = h.c[i];
        size[suit(i)] += n;
        if (ctx.locked[i] + n === 4) roots++;
        if (n === 2) eyes++;
        if (n === 3) triples++;
        if (n % 2) singles++;
      }
      const special = (!ctx.k || (ctx.k === 4 && !singles)) ? 2 :
        (triples === ctx.k && eyes === 1 ? 1 : 0);
      return 2 ** (special + roots + (size.includes(14) ? 2 : 0));
    }
    function potential(h, ctx, sh) {
      if (!sc) return 0;
      const size = ctx.sizes.slice();
      let sets = 4-ctx.k, pairs = 0, roots = 0;
      for (let i = 0; i < 27; i++) {
        if (suit(i) === ban) continue;
        const n = h.c[i];
        size[suit(i)] += n;
        if (n >= 3) sets++;
        if (n === 2) pairs++;
        if (n + ctx.locked[i] === 4) roots++;
      }
      const rich = Math.max(...size), lockedColors = ctx.sizes.filter(Boolean).length;
      const flush = lockedColors <= 1 && ctx.sizes.every((x,i) => !x || size[i] === rich)
        ? Math.max(0,rich-8) * (wall > 20 ? 8 : 4) : 0;
      const sevenBonus = ctx.k === 4 ? Math.max(0, 2-(seven(h)-sh))*Math.max(0,h.pairs-2)*4 : 0;
      return flush + roots*18 + Math.max(0,sets+pairs-3)*6 + sevenBonus;
    }

    // 川麻无振听。打过的牌仍可能点炮，定缺和已离场才是可靠的排除条件。
    function danger(i) {
      if (!sc) return 0;
      const s = suit(i), r = i%9, t = types[i];
      let risk = 0;
      for (const p of opponents) {
        if (p.missing === suits[s]) continue;
        const ds = p.discards, m = p.melds.length;
        const cleared = ds.filter(x => x[1] !== p.missing).length;
        const progress = Math.min(1, Math.max(0,(52-wall)/45));
        let ready = Math.min(1, 0.025 + 0.46*progress**2 + 0.055*cleared + 0.13*m);
        if (!cleared && !m && wall > 25) ready *= 0.3;
        const same = p.melds.filter(x => x.tile[1] === suits[s]).length;
        const off = ds.filter(x => x[1] !== p.missing && x[1] !== suits[s]).length;
        const flush = m === same && off >= 2 && cleared-off <= 1 && m+off >= 4;
        let scale = (flush ? 2.8 : 1) * (m === 4 ? 2.1 : 1);
        for (const x of p.melds) if (x.type !== "peng") scale *= 1.32;
        let seq = 0;
        const free = j => (4-Math.min(4,seen[j]))/4;
        if (r >= 2) seq += free(i-2)*free(i-1);
        if (r >= 1 && r <= 7) seq += free(i-1)*free(i+1);
        if (r <= 6) seq += free(i+1)*free(i+2);
        let chance = m === 4 ? 0.44*live[i] : 0.41*seq + 0.19*live[i];
        if (ds.includes(t)) chance *= 0.64;
        if (ds.slice(-2).includes(t)) chance *= 0.68;
        if (p.melds.some(x => x.tile === t)) chance *= 0.72;
        risk += ready * scale * chance;
      }
      return risk;
    }

    function inspect(h, ctx, list) {
      const sh = distance(h,ctx.k);
      let outs = 0, payoff = 0, claim = 0;
      for (const i of pool) {
        const left = live[i] - (h.extra === i ? 1 : 0);
        if (left <= 0) continue;
        change(h,i,1);
        if (distance(h,ctx.k) < sh) {
          outs += left;
          if (list) list.push(i);
          if (sh === 0 && sc) payoff += left*points(h,ctx);
          if (sc && h.c[i] === 3 && sh > 0) claim += left;
        }
        change(h,i,-1);
      }
      const value = payoff ? payoff/outs : 1;
      const speed = sh === 0 ? 41*Math.log1p(outs/2) : 36*Math.log1p((outs+0.35*claim)/7);
      const bonus = sh === 0 ? 44*Math.log2(value) : potential(h,ctx,sh);
      const dead = !outs ? (sh === 0 && sc && wall <= 6 ? 20 : 95) : 0;
      const score = -100*sh + speed + bonus - dead;
      return {sh,outs,value,score};
    }

    function lateReady(row) {
      return sc && row.sh === 0 && wall < 14 ? 45 : 0;
    }

    // 对候选出牌向前看一次有效摸牌，并重新挑选下一打，避免只数第一层进张。
    function future(h, ctx, row) {
      let sum = 0, weight = 0;
      for (const draw of row.draws) {
        change(h,draw,1);
        h.extra = draw;
        let high = -Infinity;
        for (let i = 0; i < 27; i++) if (h.c[i] && i !== draw && suit(i) !== ban) {
          change(h,i,-1);
          if (distance(h,ctx.k) === row.sh-1) {
            const next = inspect(h,ctx);
            const worth = 27*Math.log1p(next.outs/(next.sh ? 8 : 3))
              + 23*Math.log2(next.value) - (next.outs ? 0 : 38);
            high = Math.max(high,worth);
          }
          change(h,i,1);
        }
        change(h,draw,-1);
        h.extra = -1;
        sum += live[draw] * (Number.isFinite(high) ? high : 0);
        weight += live[draw];
      }
      return weight ? sum/weight : 0;
    }
    function bestDiscard(c,ctx,legal,deep) {
      const h = build(c), rows = [];
      const options = legal ? unique(legal).map(id) : types.map((_,i) => i).filter(i => c[i]);
      const forced = options.filter(i => suit(i) === ban);
      const cuts = forced.length ? forced : options;
      const leftBan = ban < 0 ? 0 : c.slice(9*ban,9*ban+9).reduce((a,b) => a+b,0);
      for (const i of cuts) {
        if (i === 27 && cuts.length > 1) continue;
        change(h,i,-1);
        const draws = [], row = inspect(h,ctx,draws);
        const defense = row.sh === 0 ? 5.5/Math.sqrt(row.value) :
          Math.min(32, 6+row.sh*5+(wall < 17 ? 8 : 0));
        const central = 4-Math.abs(i%9-4);
        const tie = forced.length ? (wall > 37 ? 1 : -0.3)*central : -0.25*central;
        const ready = leftBan <= 1 ? lateReady(row) : 0;
        row.score += tie + ready - defense*danger(i);
        row.tile = types[i];
        row.draws = draws;
        rows.push(row);
        change(h,i,1);
      }
      rows.sort((a,b) => b.score-a.score);
      if (deep && !forced.length && rows.length > 1) {
        const first = rows[0];
        const top = rows.filter(x => x.sh === first.sh && x.score >= first.score-35).slice(0,6);
        if (first.sh > 0 && first.sh <= 3 && top.length > 1) {
          for (const row of top) {
            const i = id(row.tile);
            change(h,i,-1);
            row.score += future(h,ctx,row) * (row.sh === 1 ? 0.98 : 0.58);
            change(h,i,1);
          }
          top.sort((a,b) => b.score-a.score);
          return top[0];
        }
      }
      return rows[0];
    }

    function kong(tile, claimed) {
      if (wall <= 0) return null;
      const i = id(tile), c = hand.slice(), melds = open.slice();
      const at = melds.findIndex(x => x.type === "peng" && x.tile === tile);
      const added = !claimed && at >= 0;
      c[i] -= claimed ? 3 : added ? 1 : 4;
      if (c[i] < 0) return null;
      if (added) melds[at] = {tile,type:"bugang"};
      else melds.push({tile,type:claimed ? "minggang" : "angang"});
      const row = inspect(build(c),context(melds));
      const payers = Math.max(1,opponents.length);
      const income = claimed ? 2 : payers*(added ? 1 : 2);
      row.score += lateReady(row) + 22 + income*(sc ? 10 : 9);
      if (sc && added) row.score -= 18*danger(i);
      if (sc && wall < 10 && row.sh) row.score -= 35;
      return row;
    }
    function turn(options) {
      if (options.canHu) return {action:"hu"};
      const ctx = context(open);
      if (options.gang.length) {
        const base = bestDiscard(hand,ctx,options.discard,false);
        let score = base?.score ?? -Infinity, pick = null;
        for (const tile of options.gang) {
          const g = kong(tile,false);
          if (!g || (base && !base.sh && base.outs && (g.sh || !g.outs))) continue;
          if (g.score > score) { score = g.score; pick = tile; }
        }
        if (pick) return {action:"gang",tile:pick};
      }
      const cut = bestDiscard(hand,ctx,options.discard,true);
      if (cut && options.discard.includes(cut.tile)) return {action:"discard",tile:cut.tile};
      return options.discard.length ? {action:"discard",tile:options.discard[0]} :
        {action:"gang",tile:options.gang[0]};
    }
    function react(options) {
      if (options.includes("hu")) return "hu";
      const pass = options.includes("pass") ? "pass" : options[0];
      if (!indicator || (!options.includes("gang") && !options.includes("peng"))) return pass;
      const {tile,seat} = indicator, i = id(tile);
      if (i < 0 || i === 27 || suit(i) === ban) return pass;
      const river = players[seat]?.discards || [];
      if (river[river.length-1] !== tile) {
        live[i] = Math.max(0,live[i]-1);
        seen[i]++;
      }
      const base = inspect(build(hand),context(open));
      let score = base.score + lateReady(base), pick = pass;
      if (options.includes("gang")) {
        const g = kong(tile,true);
        if (g && (base.sh || !base.outs || (!g.sh && g.outs)) && g.score > score) {
          score = g.score; pick = "gang";
        }
      }
      if (options.includes("peng") && hand[i] >= 2) {
        const c = hand.slice();
        c[i] -= 2;
        const after = bestDiscard(c,context([...open,{tile,type:"peng"}]),null,false);
        if (after && after.outs && after.sh <= base.sh) {
          const cost = sc ? (after.sh === base.sh ? 12 : 3) : (after.sh === base.sh ? 21 : 9);
          if (after.score-cost > score) pick = "peng";
        }
      }
      return pick;
    }
    return {exchange, missing, turn, react};
  }

  registerBot({
    name: "Codex·听潮",
    exchange(state) { return table(state).exchange(); },
    chooseMissing(state) { return table(state).missing(); },
    onTurn(state, options) { return table(state).turn(options); },
    onReact(state, options) {
      if (options.length === 1) return options[0];
      return table(state).react(options);
    }
  });
})();

