// 麻将裁判：发牌、碰杠胡、算分。不碰界面，浏览器和 Node 都能跑。
// 牌编号：0-8 万，9-17 条，18-26 筒，27 红中
(function (root) {
  const SUITS = ['w', 't', 'b'];
  const HZ = 27;
  const suitOf = t => (t === HZ ? 'z' : SUITS[(t / 9) | 0]);
  const toStr = t => (t === HZ ? 'hz' : (t % 9) + 1 + suitOf(t));
  const toInt = s => {
    if (s === 'hz') return HZ;
    const m = /^([1-9])([wtb])$/.exec(s);
    return m ? SUITS.indexOf(m[2]) * 9 + +m[1] - 1 : -1;
  };
  const countOf = tiles => { const c = Array(28).fill(0); for (const t of tiles) c[t]++; return c; };

  function rngFrom(seed) {
    let a = seed >>> 0;
    return () => {
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  // 剩下的牌能不能全拆成顺子/刻子，j 是还能用的红中数
  function meldsOnly(c, j, from) {
    let i = from;
    while (i < 27 && !c[i]) i++;
    if (i >= 27) return true;
    const k = Math.min(3, c[i]);
    if (3 - k <= j) {
      c[i] -= k;
      const ok = meldsOnly(c, j - (3 - k), i);
      c[i] += k;
      if (ok) return true;
    }
    const base = i - (i % 9);
    for (let s = Math.max(base, i - 2); s <= i && s + 2 < base + 9; s++) {
      const used = [];
      let need = 0;
      for (let x = s; x < s + 3; x++) c[x] ? used.push(x) : need++;
      if (need > j) continue;
      used.forEach(x => c[x]--);
      const ok = meldsOnly(c, j - need, i);
      used.forEach(x => c[x]++);
      if (ok) return true;
    }
    return false;
  }
  function winStandard(c0, jok) {
    const c = c0.slice(); c[HZ] = 0;
    for (let p = 0; p < 27; p++) {
      const k = Math.min(2, c[p]);
      if (2 - k > jok) continue;
      if (!k && jok < 2) continue;
      c[p] -= k;
      const ok = meldsOnly(c, jok - (2 - k), 0);
      c[p] += k;
      if (ok) return true;
    }
    return false;
  }
  function winPairs(c, jok, total) {
    if (total !== 14) return false;
    let odd = 0;
    for (let i = 0; i < 27; i++) odd += c[i] & 1;
    return odd <= jok;
  }
  // hand：手里暗牌（含胡的那张）
  function isWin(hand, rule, missing) {
    if (hand.length % 3 !== 2) return false;
    const c = countOf(hand);
    if (rule === 'hongzhong') return winPairs(c, c[HZ], hand.length) || winStandard(c, c[HZ]);
    if (missing && hand.some(t => suitOf(t) === missing)) return false;
    return winPairs(c, 0, hand.length) || winStandard(c, 0);
  }

  // 川麻算番：返回 {fan, names}；番数不封顶，分 = 2^番
  function evaluate(hand, melds) {
    const c = countOf(hand);
    const all = c.slice();
    for (const m of melds) all[m.tile] += m.type === 'peng' ? 3 : 4;
    const roots = all.filter(n => n === 4).length;
    const suits = new Set();
    all.forEach((n, t) => n && suits.add(suitOf(t)));
    const qing = suits.size === 1;
    let fan, name, rootsLeft = roots;
    if (winPairs(c, 0, hand.length)) {
      if (roots) { fan = 3; name = '龙七对'; rootsLeft--; } else { fan = 2; name = '七对'; }
    } else {
      const twos = c.filter(n => n === 2).length;
      const triplets = c.every(n => n === 0 || n === 2 || n === 3) && twos === 1;
      if (triplets && hand.length === 2) { fan = 2; name = '金钩钓'; }
      else if (triplets) { fan = 1; name = '大对子'; }
      else { fan = 0; name = '平胡'; }
    }
    const names = [];
    if (qing) { fan += 2; names.push(name === '平胡' ? '清一色' : '清' + name); } else names.push(name);
    if (rootsLeft) { fan += rootsLeft; names.push(`带${rootsLeft === 1 ? '' : rootsLeft}根`); }
    return { fan, names };
  }

  // 听哪些牌（手里 13/10/7/4/1 张）。四张都在自己这儿的牌（手里 + 碰杠）不算听，世上没有第五张
  function waits(hand, rule, missing, melds = []) {
    if (hand.length % 3 !== 1) return [];
    if (rule === 'sichuan' && missing && hand.some(t => suitOf(t) === missing)) return [];
    const own = countOf(hand), out = [];
    for (const m of melds) own[m.tile] += m.type === 'peng' ? 3 : 4;
    for (let t = 0; t < (rule === 'hongzhong' ? 28 : 27); t++) {
      if (own[t] >= 4) continue;
      if (rule === 'sichuan' && suitOf(t) === missing) continue;
      if (isWin([...hand, t], rule, missing)) out.push(t);
    }
    return out;
  }

  // 洗牌：只看规则和随机数，不看谁坐哪
  function shuffled(rule, seedOrRand) {
    const rand = typeof seedOrRand === 'function' ? seedOrRand : rngFrom(seedOrRand), wall = [];
    for (let t = 0; t < 27; t++) wall.push(t, t, t, t);
    if (rule === 'hongzhong') wall.push(HZ, HZ, HZ, HZ);
    for (let i = wall.length - 1; i > 0; i--) { const j = (rand() * (i + 1)) | 0; [wall[i], wall[j]] = [wall[j], wall[i]]; }
    return wall;
  }

  const sortTiles = h => h.sort((a, b) => a - b);
  const wait = v => Promise.resolve(v);

  // ---------- 普通电脑：只看牌的远近，水平一般，用来补位和代打 ----------
  const Basic = {
    keep(hand, t, joker) {
      if (joker && t === HZ) return 1000;
      const c = countOf(hand), v = t % 9;
      let s = (c[t] - 1) * 10 + (c[t] >= 3 ? 12 : 0);
      if (v > 0 && c[t - 1]) s += 6;
      if (v < 8 && c[t + 1]) s += 6;
      if (v > 1 && c[t - 2]) s += 3;
      if (v < 7 && c[t + 2]) s += 3;
      return s + (4 - Math.abs(4 - v)) * 0.4;
    },
    exchange(v) {
      const hand = v.hand.map(toInt);
      let best = null;
      for (const s of SUITS) {
        const g = hand.filter(t => suitOf(t) === s);
        if (g.length < 3) continue;
        if (!best || g.length < best.length) best = g;
      }
      return best.sort((a, b) => Basic.keep(best, a) - Basic.keep(best, b)).slice(0, 3).map(toStr);
    },
    chooseMissing(v) {
      const n = { w: 0, t: 0, b: 0 };
      v.hand.forEach(s => n[s[1]]++);
      return SUITS.slice().sort((a, b) => n[a] - n[b])[0];
    },
    onTurn(v, o) {
      if (o.canHu) return { action: 'hu' };
      if (o.gang.length) return { action: 'gang', tile: o.gang[0] };
      const hand = v.hand.map(toInt), jok = v.rule === 'hongzhong';
      const legal = o.discard.map(toInt);
      legal.sort((a, b) => Basic.keep(hand, a, jok) - Basic.keep(hand, b, jok));
      return { action: 'discard', tile: toStr(legal[0]) };
    },
    onReact(v, o) {
      if (o.includes('hu')) return 'hu';
      if (o.includes('gang')) return 'gang';
      if (o.includes('peng')) return 'peng';
      return 'pass';
    },
  };

  const show = a => { let s; try { s = JSON.stringify(a); } catch { } return String(s).slice(0, 120); };
  // 只留规则认的内容，别的字段一律不存
  const clean = (kind, a) => kind === 'exchange' ? a.slice() : kind !== 'onTurn' ? a : a.action === 'hu' ? { action: 'hu' } : { action: a.action, tile: a.tile };
  const replayError = (code, id, msg) => Object.assign(new Error(msg), { replay: code, id });

  class Hand {
    /* opts: rule, seed, dealer, names[4], agents[4], haidi(海底加番), onEvent, replay{}（已有的操作）, strict（缺一个操作就报错，复算用）, onAnswer, onReplay
       agent: { ask(kind, view, options) -> Promise } */
    constructor(opts) {
      Object.assign(this, { haidi: false, replay: {}, strict: false, onEvent: () => {}, onAnswer: () => {}, onReplay: () => {} }, opts);
      this.rand = rngFrom(this.seed);
      this.askId = 0;
      this.players = [0, 1, 2, 3].map(seat => ({
        seat, name: this.names[seat], hand: [], melds: [], discards: [], missing: null, hu: null, delta: 0, errors: 0,
      }));
      this.kongs = [];
      this.ledger = [];
      this.last = null;
      this.turn = this.dealer;
      this.drawn = null;
      this.phase = 'deal';
      this.huOrder = [];
    }
    get live() { return this.players.filter(p => !p.hu); }
    others(seat) { return [1, 2, 3].map(i => this.players[(seat + i) % 4]).filter(p => !p.hu); }
    nextLive(seat) { for (let i = 1; i < 4; i++) { const p = this.players[(seat + i) % 4]; if (!p.hu) return p.seat; } return seat; }
    emit(type, data = {}) { return wait(this.onEvent(type, data)); }

    // 某个座位能看到的一切：自己的手牌 + 桌面公开信息
    view(seat) {
      const me = this.players[seat];
      return {
        rule: this.rule, me: seat, dealer: this.dealer, turn: this.turn,
        hand: me.hand.map(toStr),
        drawn: this.turn === seat && this.drawn != null ? toStr(this.drawn) : null,
        missing: me.missing, wallLeft: this.wall.length,
        lastDiscard: this.last ? { tile: toStr(this.last.tile), seat: this.last.seat } : null,
        players: this.players.map(p => ({
          seat: p.seat, name: p.name, missing: p.missing, handCount: p.hand.length,
          hu: !!p.hu, huTile: p.hu ? toStr(p.hu.tile) : null, delta: p.delta,
          melds: p.melds.map(m => ({ type: m.type, tile: toStr(m.tile), from: m.from })),
          discards: p.discards.map(toStr),
        })),
      };
    }

    async ask(seat, kind, options, valid) {
      const id = this.askId++;
      if (Object.prototype.hasOwnProperty.call(this.replay, id)) {
        const old = this.replay[id];
        if (!valid(old)) throw replayError('illegal', id, `第 ${id + 1} 个操作不合规则：${this.players[seat].name} ${kind} ${show(old)}`);
        // basic()：同一处境下普通电脑会怎么打，复算用它核对代打
        this.onReplay(id, { seat, kind, answer: clean(kind, old), basic: () => clean(kind, Basic[kind](this.view(seat), options)) });
        return clean(kind, old);
      }
      if (this.strict) throw replayError('missing', id, `缺第 ${id + 1} 个操作（${this.players[seat].name} ${kind}）`);
      const view = this.view(seat);
      let a, why = null;
      try {
        a = await this.agents[seat].ask(kind, view, options);
        if (!valid(a)) why = '返回了不合规则的结果：' + show(a);
      } catch (e) { why = (e && e.message) || String(e); }
      if (why) { this.fault(seat, kind, why); a = Basic[kind](view, options); }
      a = clean(kind, a);
      this.onAnswer(id, a, { seat, kind, sub: !!why, why });
      return a;
    }
    // 记录里不能有用不上的操作
    checkLeftover() {
      const extra = Object.keys(this.replay).filter(k => !(/^(0|[1-9]\d*)$/.test(k) && +k < this.askId));
      if (extra.length) throw replayError('extra', extra[0], `多出 ${extra.length} 个用不上的操作（${extra.slice(0, 3).join('、')}）`);
    }
    fault(seat, kind, msg) { this.players[seat].errors++; this.onEvent('fault', { seat, kind, msg }); }

    pay(from, to, amt, why) {
      this.players[from].delta -= amt; this.players[to].delta += amt;
      this.ledger.push({ from, to, amt, why });
    }

    async play() {
      const wall = shuffled(this.rule, this.rand);
      this.wall = wall;
      for (let i = 0; i < 4; i++) { const p = this.players[(this.dealer + i) % 4]; p.hand = sortTiles(wall.splice(0, 13)); }
      const d = this.players[this.dealer];
      this.drawn = wall.shift(); d.hand.push(this.drawn); sortTiles(d.hand);
      await this.emit('deal');

      if (this.rule === 'sichuan') await this.prepareSichuan();
      else for (let i = 0; i < 4; i++) {
        const p = this.players[(this.dealer + i) % 4];
        if (p.hand.filter(t => t === HZ).length === 4) return this.endHongzhong(p, HZ, '起手四红中');
      }
      this.phase = 'play';
      return this.loop();
    }

    async prepareSichuan() {
      this.phase = 'exchange';
      let dice, sum;
      do { dice = [1 + ((this.rand() * 6) | 0), 1 + ((this.rand() * 6) | 0)]; sum = dice[0] + dice[1]; } while (sum === 5 || sum === 9);
      // 从自家逆时针数（下家=2）：拿那一家的三张
      const off = (sum - 1) % 4;
      this.exchangeInfo = { dice, off, text: { 1: '拿下家的牌', 2: '跟对家换', 3: '拿上家的牌' }[off] };
      await this.emit('exchangeStart');
      const picks = await Promise.all(this.players.map(p => this.ask(p.seat, 'exchange', null, a => {
        if (!Array.isArray(a) || a.length !== 3 || !a.every(x => typeof x === 'string')) return false;
        const ts = a.map(toInt);
        if (ts.some(t => t < 0 || t > 26) || new Set(ts.map(suitOf)).size !== 1) return false;
        const c = countOf(p.hand);
        return ts.every(t => c[t]-- > 0);
      })));
      const given = picks.map(a => a.map(toInt));
      this.players.forEach((p, i) => given[i].forEach(t => p.hand.splice(p.hand.indexOf(t), 1)));
      this.players.forEach((p, i) => { p.got = given[(i + off) % 4]; p.hand.push(...p.got); sortTiles(p.hand); });
      this.drawn = null;
      await this.emit('exchanged');
      this.phase = 'missing';
      const miss = await Promise.all(this.players.map(p => this.ask(p.seat, 'chooseMissing', null, a => SUITS.includes(a))));
      this.players.forEach((p, i) => { p.missing = miss[i]; });
      await this.emit('missing');
    }

    canHu(p, extra) { return isWin(extra == null ? p.hand : [...p.hand, extra], this.rule, p.missing); }

    turnOptions(p, afterPeng) {
      const o = { canHu: false, gang: [], discard: [] };
      if (!afterPeng) {
        o.canHu = this.canHu(p);
        if (this.wall.length) {
          const c = countOf(p.hand);
          for (let t = 0; t < 27; t++) {
            if (!c[t] || suitOf(t) === p.missing) continue;
            if (c[t] === 4 || p.melds.some(m => m.type === 'peng' && m.tile === t)) o.gang.push(toStr(t));
          }
        }
      }
      const uniq = [...new Set(p.hand)];
      const must = uniq.filter(t => suitOf(t) === p.missing);
      o.discard = (must.length ? must : uniq).map(toStr);
      return o;
    }

    async loop() {
      let needDraw = false, afterPeng = false;
      this.afterKong = null;
      for (;;) {
        const p = this.players[this.turn];
        if (needDraw) {
          if (!this.wall.length) return this.endWall();
          this.drawn = this.wall.shift();
          p.hand.push(this.drawn); sortTiles(p.hand);
          await this.emit('draw', { seat: p.seat });
        }
        const o = this.turnOptions(p, afterPeng);
        const act = await this.ask(p.seat, 'onTurn', o, a => !!a && typeof a === 'object' && (
          (a.action === 'hu' && o.canHu) || (a.action === 'gang' && o.gang.includes(a.tile)) || (a.action === 'discard' && o.discard.includes(a.tile))));
        needDraw = true; afterPeng = false;

        if (act.action === 'hu') {
          if (this.rule === 'hongzhong') return this.endHongzhong(p, this.drawn == null ? p.hand[p.hand.length - 1] : this.drawn, '自摸');
          await this.huSelf(p);
          if (this.live.length === 1) return this.finish('三家胡牌');
          this.afterKong = null; this.drawn = null; this.turn = this.nextLive(p.seat);
          continue;
        }

        if (act.action === 'gang') {
          const t = toInt(act.tile), c = countOf(p.hand);
          this.drawn = null;
          if (c[t] === 4) {
            p.hand = p.hand.filter(x => x !== t);
            p.melds.push({ type: 'angang', tile: t, from: p.seat });
            this.kong(p, 'angang', t, this.others(p.seat).map(q => [q.seat, 2]));
            await this.emit('gang', { seat: p.seat, tile: t, kind: 'angang' });
          } else {
            p.hand.splice(p.hand.indexOf(t), 1);
            this.last = { tile: t, seat: p.seat };
            await this.emit('bugangTry', { seat: p.seat, tile: t });
            if (this.rule === 'sichuan') {
              this.robbing = true; const winners = await this.askHu(p, t); this.robbing = false;
              if (winners.length) {
                await this.huFrom(winners, p, t, '抢杠');
                if (this.live.length === 1) return this.finish('三家胡牌');
                this.afterKong = null; this.turn = this.nextLive(winners[winners.length - 1].seat);
                continue;
              }
            }
            p.melds.find(m => m.type === 'peng' && m.tile === t).type = 'bugang';
            this.kong(p, 'bugang', t, this.others(p.seat).map(q => [q.seat, 1]));
            await this.emit('gang', { seat: p.seat, tile: t, kind: 'bugang' });
          }
          continue;
        }

        // 出牌
        const t = toInt(act.tile);
        p.hand.splice(p.hand.indexOf(t), 1);
        p.discards.push(t);
        this.last = { tile: t, seat: p.seat };
        this.drawn = null;
        await this.emit('discard', { seat: p.seat, tile: t });

        const claims = await Promise.all(this.others(p.seat).map(async q => {
          const c = countOf(q.hand), opt = [];
          if (this.rule === 'sichuan' && this.canHu(q, t)) opt.push('hu');
          if (t !== HZ && suitOf(t) !== q.missing) {
            if (c[t] >= 3 && this.wall.length) opt.push('gang');
            if (c[t] >= 2) opt.push('peng');
          }
          if (!opt.length) return { q, a: 'pass' };
          opt.push('pass');
          return { q, a: await this.ask(q.seat, 'onReact', opt, a => opt.includes(a)) };
        }));
        const winners = claims.filter(x => x.a === 'hu').map(x => x.q);
        if (winners.length) {
          p.discards.pop();
          await this.huFrom(winners, p, t, this.afterKong ? '杠上炮' : '');
          if (this.live.length === 1) return this.finish('三家胡牌');
          this.afterKong = null; this.turn = this.nextLive(winners[winners.length - 1].seat);
          continue;
        }
        this.afterKong = null;
        const g = claims.find(x => x.a === 'gang') || claims.find(x => x.a === 'peng');
        if (g) {
          const q = g.q;
          p.discards.pop();
          const n = g.a === 'gang' ? 3 : 2;
          for (let i = 0; i < n; i++) q.hand.splice(q.hand.indexOf(t), 1);
          this.turn = q.seat;
          if (g.a === 'gang') {
            q.melds.push({ type: 'minggang', tile: t, from: p.seat });
            this.kong(q, 'minggang', t, [[p.seat, 2]]);
            await this.emit('gang', { seat: q.seat, tile: t, kind: 'minggang', from: p.seat });
          } else {
            q.melds.push({ type: 'peng', tile: t, from: p.seat });
            needDraw = false; afterPeng = true;
            await this.emit('peng', { seat: q.seat, tile: t, from: p.seat });
          }
          continue;
        }
        this.turn = this.nextLive(p.seat);
      }
    }

    kong(p, type, tile, pays) {
      const why = { angang: '暗杠', bugang: '巴杠', minggang: '点杠' }[type];
      const rec = { seat: p.seat, type, tile, pays, from: type === 'minggang' ? pays[0][0] : null, moved: false };
      pays.forEach(([s, a]) => this.pay(s, p.seat, a, why));
      this.kongs.push(rec);
      this.afterKong = rec;
    }

    async askHu(from, tile) {
      const rs = await Promise.all(this.others(from.seat).map(async q => {
        if (!this.canHu(q, tile)) return null;
        const opt = ['hu', 'pass'];
        return (await this.ask(q.seat, 'onReact', opt, a => opt.includes(a))) === 'hu' ? q : null;
      }));
      return rs.filter(Boolean);
    }

    record(p, tile, names, fan, pts, self, from) {
      p.hu = { tile, names, fan, pts, self, from, order: this.huOrder.length + 1 };
      this.huOrder.push(p.seat);
    }

    async huSelf(p) {
      const tile = this.drawn == null ? p.hand[p.hand.length - 1] : this.drawn;
      const e = evaluate(p.hand, p.melds);
      let fan = e.fan; const names = e.names.slice();
      const k = this.afterKong;
      if (k) { fan++; names.push('杠上花'); }
      if (this.haidi && !this.wall.length) { fan++; names.push('海底'); }
      const pts = 2 ** fan + 1;
      const payers = this.others(p.seat).map(q => q.seat);
      // 承包制：点杠后杠上花，由点杠的人一个人把几家的份全付了
      const boss = k && k.type === 'minggang' && payers.includes(k.from) ? k.from : null;
      if (boss != null) this.pay(boss, p.seat, pts * payers.length, '杠上花承包 ' + names.join(' '));
      else payers.forEach(s => this.pay(s, p.seat, pts, '自摸 ' + names.join(' ')));
      if (!this.firstHu) this.firstHu = { dealer: p.seat };
      p.hand.splice(p.hand.indexOf(tile), 1);
      this.record(p, tile, names, fan, pts, true, boss);
      await this.emit('hu', { seats: [p.seat], self: true, tile, boss });
    }

    async huFrom(winners, from, tile, extra) {
      if (!this.firstHu) this.firstHu = { dealer: winners.length > 1 ? from.seat : winners[0].seat };
      for (const w of winners) {
        const e = evaluate([...w.hand, tile], w.melds);
        let fan = e.fan; const names = e.names.slice();
        if (extra) { fan++; names.push(extra); }
        if (this.haidi && !this.wall.length) { fan++; names.push('海底'); }
        const pts = 2 ** fan;
        this.pay(from.seat, w.seat, pts, '点炮 ' + names.join(' '));
        this.record(w, tile, names, fan, pts, false, from.seat);
      }
      if (extra === '杠上炮' && this.afterKong && !this.afterKong.moved) {
        // 杠分转给胡牌的人；一炮多响就平分，除不尽的先给离得近的
        const k = this.afterKong; k.moved = true;
        const sum = k.pays.reduce((s, x) => s + x[1], 0);
        winners.forEach((w, i) => {
          const a = Math.floor(sum / winners.length) + (i < sum % winners.length ? 1 : 0);
          if (a) this.pay(from.seat, w.seat, a, '杠分转移');
        });
      }
      await this.emit('hu', { seats: winners.map(w => w.seat), self: false, tile, from: from.seat, extra });
    }

    async endWall() {
      if (this.rule === 'hongzhong') {
        this.refund(this.kongs, '流局退杠');
        return this.finish('流局');
      }
      const left = this.live.map(p => {
        const suits = new Set([...p.hand, ...p.melds.map(m => m.tile)].map(suitOf));
        const ws = waits(p.hand, 'sichuan', p.missing, p.melds);
        const min = ws.length ? Math.min(...ws.map(t => 2 ** evaluate([...p.hand, t], p.melds).fan)) : 0;
        p.end = suits.size === 3 ? '花猪' : ws.length ? '有叫' : '没叫';
        p.waits = ws;
        return { p, pig: suits.size === 3, min };
      });
      for (const a of left) for (const b of left) {
        if (a === b) continue;
        if (a.pig) { if (!b.pig) this.pay(a.p.seat, b.p.seat, Math.max(8, b.min), '查花猪'); }
        else if (!a.min && b.min) this.pay(a.p.seat, b.p.seat, b.min, '查叫');
      }
      this.refund(this.kongs.filter(k => { const p = this.players[k.seat]; return !p.hu && p.end !== '有叫'; }), '没叫退杠');
      return this.finish('牌摸完了');
    }
    refund(ks, why) {
      ks.filter(k => !k.moved).forEach(k => k.pays.forEach(([s, a]) => this.pay(k.seat, s, a, why)));
    }

    async endHongzhong(p, tile, how) {
      const has = p.hand.includes(HZ);
      const codes = this.wall.splice(0, has ? 4 : 6);
      const n = codes.filter(t => t !== HZ && [0, 4, 8].includes(t % 9)).length;
      const pts = n + 1;
      this.others(p.seat).forEach(q => this.pay(q.seat, p.seat, pts, how));
      this.codes = { tiles: codes, n, has };
      this.firstHu = { dealer: p.seat };
      const i = p.hand.indexOf(tile); if (i >= 0) p.hand.splice(i, 1);
      this.record(p, tile, [how, `中${n}码`], null, pts, true, null);
      await this.emit('hu', { seats: [p.seat], self: true, tile, four: how !== '自摸' });
      return this.finish('胡牌');
    }

    async finish(reason) {
      this.checkLeftover();
      this.phase = 'end'; this.reason = reason;
      const r = { reason, deltas: this.players.map(p => p.delta), nextDealer: this.firstHu ? this.firstHu.dealer : this.dealer };
      await this.emit('end', r);
      return r;
    }
  }

  const VERSION = 2; // 规则、发牌或普通电脑的打法有变化就加一，旧对局记录不再拿来复算
  const api = { VERSION, shuffled, Hand, Basic, SUITS, HZ, suitOf, toStr, toInt, countOf, isWin, evaluate, waits, rngFrom };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.MJ = api;
})(typeof self !== 'undefined' ? self : this);
