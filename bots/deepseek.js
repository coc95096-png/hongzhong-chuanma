registerBot({
  name: "DeepSeek麻将",

  // ==================== 川麻：换三张 ====================
  exchange(state) {
    const hand = state.hand;
    const suits = { w: [], t: [], b: [] };
    for (const t of hand) {
      if (t === "hz") continue;
      suits[t[1]].push(t);
    }
    let bestSuit = null, bestScore = Infinity;
    for (const s of ["w", "t", "b"]) {
      const arr = suits[s];
      if (arr.length < 3) continue;
      const cmap = {};
      for (const t of arr) { const n = parseInt(t[0], 10); cmap[n] = (cmap[n] || 0) + 1; }
      let score = arr.length * 0.5;
      for (const n in cmap) {
        const c = cmap[n];
        if (c >= 2) score += 3;
        if (c >= 3) score += 2;
        if (cmap[+n + 1]) score += 2;
        if (cmap[+n - 1]) score += 2;
      }
      if (score < bestScore) { bestScore = score; bestSuit = s; }
    }
    if (!bestSuit) {
      let maxLen = 0;
      for (const s of ["w", "t", "b"]) {
        if (suits[s].length > maxLen) { maxLen = suits[s].length; bestSuit = s; }
      }
    }
    const arr = suits[bestSuit].slice();
    const cmap = {};
    for (const t of arr) cmap[t] = (cmap[t] || 0) + 1;
    const scored = arr.map(t => {
      const n = parseInt(t[0], 10);
      let useful = 0;
      if (cmap[t] >= 2) useful += 5;
      if (cmap[t] >= 3) useful += 5;
      for (const d of [-2, -1, 1, 2]) {
        const nn = n + d;
        if (nn >= 1 && nn <= 9) {
          const tt = nn + bestSuit;
          if (cmap[tt]) useful += Math.abs(d) === 1 ? 2 : 1;
        }
      }
      if (n === 1 || n === 9) useful -= 1;
      return { tile: t, useful };
    });
    scored.sort((a, b) => a.useful - b.useful);
    return scored.slice(0, 3).map(x => x.tile);
  },

  // ==================== 川麻：定缺 ====================
  chooseMissing(state) {
    const cnt = { w: 0, t: 0, b: 0 };
    const pairs = { w: 0, t: 0, b: 0 };
    const conn = { w: 0, t: 0, b: 0 };
    const cmap = { w: {}, t: {}, b: {} };
    for (const t of state.hand) {
      if (t === "hz") continue;
      const s = t[1];
      cnt[s]++;
      cmap[s][t] = (cmap[s][t] || 0) + 1;
    }
    for (const s of ["w", "t", "b"]) {
      for (const k in cmap[s]) {
        if (cmap[s][k] >= 2) pairs[s]++;
        const n = parseInt(k[0], 10);
        if (cmap[s][(n + 1) + s]) conn[s]++;
      }
    }
    let best = "w", bestScore = Infinity;
    for (const s of ["w", "t", "b"]) {
      const score = cnt[s] * 10 + pairs[s] * 3 + conn[s] * 2;
      if (score < bestScore) { bestScore = score; best = s; }
    }
    return best;
  },

  // ==================== 轮到自己 ====================
  onTurn(state, options) {
    const rule = state.rule;
    const hand = state.hand;
    const me = state.me;
    const meldCount = state.players[me].melds.length;

    if (options.canHu) return { action: "hu" };

    if (options.gang && options.gang.length > 0) {
      const { counts, jokers } = analyzeHand(hand, rule, state.missing);
      const sevenSh = shantenSevenPairs(counts, meldCount, jokers);
      const stdSh = rule === "hongzhong"
        ? shantenHongzhongApprox(counts, jokers, meldCount)
        : shantenNoJoker(counts, meldCount);
      const isSevenReady = sevenSh <= 0 && sevenSh <= stdSh;
      if (!(isSevenReady && meldCount === 0)) {
        return { action: "gang", tile: options.gang[0] };
      }
    }

    const discard = chooseDiscard(state, hand, meldCount, options.discard, rule);
    return { action: "discard", tile: discard };
  },

  // ==================== 别人出牌 / 抢杠 ====================
  onReact(state, options) {
    const rule = state.rule;
    const hand = state.hand;
    const me = state.me;
    const meldCount = state.players[me].melds.length;
    const tile = state.lastDiscard ? state.lastDiscard.tile : null;
    const missing = state.missing;
    if (!tile) return "pass";

    if (options.includes("hu")) return "hu";

    if (options.includes("gang")) {
      const { counts, jokers } = analyzeHand(hand, rule, missing);
      const sevenSh = shantenSevenPairs(counts, meldCount, jokers);
      const stdSh = rule === "hongzhong"
        ? shantenHongzhongApprox(counts, jokers, meldCount)
        : shantenNoJoker(counts, meldCount);
      const isSevenReady = sevenSh <= 0 && sevenSh <= stdSh;
      if (!(isSevenReady && meldCount === 0)) {
        return "gang";
      }
    }

    if (options.includes("peng")) {
      const { counts: curCounts, jokers: curJokers } = analyzeHand(hand, rule, missing);
      const curSh = getShanten(curCounts, curJokers, meldCount, rule);

      const newHand = hand.slice();
      for (let k = 0; k < 2; k++) {
        const p = newHand.indexOf(tile);
        if (p !== -1) newHand.splice(p, 1);
      }
      const newMeldCount = meldCount + 1;

      let candidates = [...new Set(newHand)];
      if (rule === "sichuan" && missing) {
        const missTiles = candidates.filter(t => t !== "hz" && t[1] === missing);
        if (missTiles.length > 0) candidates = missTiles;
      }

      let bestSh = Infinity;
      for (const d of candidates) {
        const h2 = newHand.slice();
        const p = h2.indexOf(d);
        if (p === -1) continue;
        h2.splice(p, 1);
        const { counts: c2, jokers: j2 } = analyzeHand(h2, rule, missing);
        const sh = getShanten(c2, j2, newMeldCount, rule);
        if (sh < bestSh) bestSh = sh;
      }

      if (bestSh < curSh) return "peng";
      if (bestSh === curSh) {
        if (rule === "hongzhong") return "peng";
        if (meldCount >= 2) return "peng";
      }
    }

    return "pass";
  }
});

// ==================== 内部辅助函数 ====================
function idx(tile) {
  if (tile === "hz") return 27;
  const n = parseInt(tile[0], 10);
  const s = tile[1];
  const base = s === "w" ? 0 : s === "t" ? 9 : 18;
  return base + n - 1;
}

function analyzeHand(hand, rule, missing) {
  const counts = new Array(27).fill(0);
  let jokers = 0;
  for (const t of hand) {
    if (t === "hz") { jokers++; continue; }
    if (rule === "sichuan" && missing && t[1] === missing) continue;
    counts[idx(t)]++;
  }
  return { counts, jokers: rule === "hongzhong" ? jokers : 0 };
}

function getShanten(counts, jokers, meldCount, rule) {
  if (rule === "hongzhong") return shantenHongzhongApprox(counts, jokers, meldCount);
  return Math.min(shantenNoJoker(counts, meldCount), shantenSevenPairs(counts, meldCount, 0));
}

function shantenNoJoker(counts, meldCount) {
  const need = 4 - meldCount;
  if (need < 0) return -1;
  const memo = new Map();

  function dfs(c, left, pair) {
    let i = 0;
    while (i < 27 && c[i] === 0) i++;
    if (i === 27) return 0;

    if (left === 0) {
      if (pair === 1) return 0;
      for (let k = i; k < 27; k++) if (c[k] >= 2) return 1;
      return 0;
    }

    const key = c.join("") + "|" + left + "|" + pair;
    const cached = memo.get(key);
    if (cached !== undefined) return cached;

    let best = 0;

    if (pair === 0 && c[i] >= 2) {
      c[i] -= 2;
      best = Math.max(best, 1 + dfs(c, left, 1));
      c[i] += 2;
    }
    if (c[i] >= 3) {
      c[i] -= 3;
      best = Math.max(best, 2 + dfs(c, left - 1, pair));
      c[i] += 3;
    }
    if (i % 9 <= 6 && c[i] >= 1 && c[i + 1] >= 1 && c[i + 2] >= 1) {
      c[i]--; c[i + 1]--; c[i + 2]--;
      best = Math.max(best, 2 + dfs(c, left - 1, pair));
      c[i]++; c[i + 1]++; c[i + 2]++;
    }
    if (c[i] >= 2) {
      c[i] -= 2;
      best = Math.max(best, 1 + dfs(c, left - 1, pair));
      c[i] += 2;
    }
    if (i % 9 <= 7 && c[i] >= 1 && c[i + 1] >= 1) {
      c[i]--; c[i + 1]--;
      best = Math.max(best, 1 + dfs(c, left - 1, pair));
      c[i]++; c[i + 1]++;
    }
    if (i % 9 <= 6 && c[i] >= 1 && c[i + 2] >= 1) {
      c[i]--; c[i + 2]--;
      best = Math.max(best, 1 + dfs(c, left - 1, pair));
      c[i]++; c[i + 2]++;
    }

    c[i]--;
    best = Math.max(best, dfs(c, left, pair));
    c[i]++;

    memo.set(key, best);
    return best;
  }

  const bestVal = dfs(counts.slice(), need, 0);
  return 2 * need - bestVal;
}

function shantenSevenPairs(counts, meldCount, jokers) {
  if (meldCount > 0) return Infinity;
  let pairs = 0, singles = 0;
  for (let i = 0; i < 27; i++) {
    const c = counts[i];
    pairs += Math.floor(c / 2);
    if (c % 2 === 1) singles++;
  }
  if (jokers > 0) {
    const use = Math.min(jokers, singles);
    pairs += use; singles -= use;
    pairs += Math.floor((jokers - use) / 2);
  }
  return Math.max(-1, 6 - Math.min(pairs, 7));
}

function shantenHongzhongApprox(counts, jokers, meldCount) {
  const std = shantenNoJoker(counts, meldCount);
  const stdJ = Math.max(-1, std - jokers);
  const sevenJ = shantenSevenPairs(counts, meldCount, jokers);
  return Math.min(stdJ, sevenJ);
}

function getVisibleCounts(state) {
  const v = new Array(28).fill(0);
  for (const p of state.players) {
    for (const d of p.discards) v[idx(d)]++;
    for (const m of p.melds) {
      const id = idx(m.tile);
      v[id] += m.type === "peng" ? 3 : 4;
    }
  }
  return v;
}

function countEffective(counts, jokers, meldCount, rule, visible) {
  const curSh = getShanten(counts, jokers, meldCount, rule);
  let total = 0;
  for (let t = 0; t < 27; t++) {
    const rem = 4 - (visible[t] || 0) - counts[t];
    if (rem <= 0) continue;
    counts[t]++;
    const sh = getShanten(counts, jokers, meldCount, rule);
    counts[t]--;
    if (sh < curSh) total += rem;
  }
  if (rule === "hongzhong") {
    const remJ = 4 - (visible[27] || 0) - jokers;
    if (remJ > 0) {
      const sh = getShanten(counts, jokers + 1, meldCount, rule);
      if (sh < curSh) total += remJ;
    }
  }
  return total;
}

function estimateFanSichuan(hand, melds, missing) {
  let fan = 0;
  const suitCount = { w: 0, t: 0, b: 0 };
  const tileCount = {};
  for (const t of hand) {
    if (t === "hz") continue;
    if (missing && t[1] === missing) continue;
    suitCount[t[1]]++;
    tileCount[t] = (tileCount[t] || 0) + 1;
  }
  for (const m of melds) {
    if (m.tile !== "hz") suitCount[m.tile[1]] += 3;
  }

  let maxSuit = 0, totalNonMissing = 0;
  for (const s of ["w", "t", "b"]) {
    if (s === missing) continue;
    totalNonMissing += suitCount[s];
    if (suitCount[s] > maxSuit) maxSuit = suitCount[s];
  }
  if (totalNonMissing > 0 && maxSuit / totalNonMissing >= 0.75) {
    if (maxSuit >= 11) fan += 2;
    else if (maxSuit >= 8) fan += 1;
  }

  if (melds.length === 0) {
    let pairs = 0, roots = 0;
    for (const k in tileCount) {
      const c = tileCount[k];
      pairs += Math.floor(c / 2);
      if (c >= 4) roots++;
    }
    if (pairs >= 5) {
      fan += 2;
      if (roots > 0) fan += 1;
    }
  }

  if (melds.length >= 2) fan += 1;

  let rootCount = 0;
  for (const k in tileCount) if (tileCount[k] >= 4) rootCount++;
  for (const m of melds) {
    if (m.type === "angang" || m.type === "bugang") rootCount++;
    else if (m.type === "peng" && tileCount[m.tile] >= 1) rootCount++;
  }
  fan += rootCount;

  if (melds.length === 4) fan += 2;
  return fan;
}

function chooseDiscard(state, hand, meldCount, optionsDiscard, rule) {
  const visible = getVisibleCounts(state);
  const candidates = [...new Set(optionsDiscard)];
  const missing = state.missing;

  // 川麻：定缺花色必须打，单独快速处理
  if (rule === "sichuan" && missing) {
    const missTiles = candidates.filter(t => t !== "hz" && t[1] === missing);
    if (missTiles.length > 0) {
      let bestTile = missTiles[0], bestDanger = Infinity;
      for (const tile of missTiles) {
        let danger = 0;
        for (let s = 0; s < 4; s++) {
          if (s === state.me) continue;
          const p = state.players[s];
          if (p.hu) continue;
          if (p.discards.includes(tile)) continue;
          danger++;
        }
        if (danger < bestDanger) { bestDanger = danger; bestTile = tile; }
      }
      return bestTile;
    }
  }

  const scored = [];
  for (const tile of candidates) {
    const newHand = hand.slice();
    const p = newHand.indexOf(tile);
    if (p === -1) continue;
    newHand.splice(p, 1);

    const { counts, jokers } = analyzeHand(newHand, rule, missing);
    const sh = getShanten(counts, jokers, meldCount, rule);
    scored.push({ tile, sh, counts, jokers, newHand });
  }
  if (scored.length === 0) return optionsDiscard[0];

  let minSh = Infinity;
  for (const s of scored) if (s.sh < minSh) minSh = s.sh;

  let bestCandidates = scored.filter(s => s.sh === minSh);
  if (bestCandidates.length > 3) bestCandidates = bestCandidates.slice(0, 3);

  let bestTile = bestCandidates[0].tile;
  let bestValue = -Infinity;

  for (const cand of bestCandidates) {
    const eff = countEffective(cand.counts.slice(), cand.jokers, meldCount, rule, visible);

    let danger = 0;
    if (rule === "sichuan") {
      const suit = cand.tile === "hz" ? "z" : cand.tile[1];
      for (let s = 0; s < 4; s++) {
        if (s === state.me) continue;
        const p = state.players[s];
        if (p.hu) continue;
        if (p.missing === suit) continue;
        if (p.discards.includes(cand.tile)) continue;
        danger++;
      }
    }

    let penalty = 0;
    if (rule === "hongzhong" && cand.tile === "hz") penalty = 1000;

    const wallLeft = state.wallLeft;
    const fanWeight = wallLeft > 25 ? 6 : wallLeft > 15 ? 3 : 1;
    const dangerWeight = wallLeft > 25 ? 2 : wallLeft > 15 ? 6 : 15;

    let fanBonus = 0;
    if (rule === "sichuan") {
      const fan = estimateFanSichuan(cand.newHand, state.players[state.me].melds, missing);
      fanBonus = Math.pow(2, fan) * fanWeight;
    }

    const value = eff * 10 + fanBonus - danger * dangerWeight - penalty;
    if (value > bestValue) { bestValue = value; bestTile = cand.tile; }
  }

  return bestTile;
}