const E = require('../engine.js'), assert = require('assert');
const T = s => s.trim().split(/\s+/).flatMap(g => { const u = g.slice(-1); return g === 'hz' ? [27] : [...g.slice(0, -1)].map(d => E.toInt(d + u)); });
const M = (type, s) => ({ type, tile: E.toInt(s), from: 0 });
const pts = (h, m = []) => { assert(E.isWin(T(h), 'sichuan', null), 'should win ' + h); return E.evaluate(T(h), m).fan; };
// —— 逐行对照用户发的计分表（番数）
assert.equal(pts('123w 456w 789w 234t 55t'), 0);                               // 平胡
assert.equal(pts('123w 456w 789w 55t', [M('minggang', '2t')]), 1);              // 平胡带根
assert.equal(pts('123w 456w 55t', [M('minggang', '2t'), M('angang', '8w')]), 2);
assert.equal(pts('111w 222w 333t 444t 55t'), 1);                               // 大对子
assert.equal(pts('111w 222w 333t 55t', [M('bugang', '4t')]), 2);
assert.equal(pts('55t', [M('peng','1w'),M('peng','2w'),M('peng','3t'),M('peng','4t')]), 2); // 金钩钓
assert.equal(pts('55t', [M('minggang','1w'),M('peng','2w'),M('peng','3t'),M('peng','4t')]), 3);
assert.equal(pts('1133557w 7w 2244t 88t'), 2);                                 // 七对
assert.equal(pts('1111w 3355w 2244t 88t'), 3);                                 // 龙七对
assert.equal(pts('123w 456w 789w 234w 55w'), 2);                               // 清一色
assert.equal(pts('111w 222w 333w 55w', [M('peng','8w')]), 3);                  // 清大对
assert.equal(pts('55w', [M('peng','1w'),M('peng','2w'),M('peng','3w'),M('peng','4w')]), 4); // 清金钩钓
assert.equal(pts('1133557799w 2244w'), 4);                                     // 清七对
assert.equal(pts('55w', ['1w','2w','3w','4w'].map(x => M('angang', x))), 8);   // 清十八罗汉，杠上花再+1=9番
assert.equal(pts('111w 123w 456w 789w 55t'), 1);                               // 手里四张也是根
assert.equal(pts('23w 1w 456w 789w 55t', [M('peng','1w')]), 1);                // 碰三张+手里一张
// 不能胡
assert(!E.isWin(T('123w 456w 789w 234t 5t 6t'), 'sichuan', null));
assert(!E.isWin(T('123w 456w 789w 234t 55t'), 'sichuan', 't'));
// 红中
const hz = (s, n) => [...T(s), ...Array(n).fill(27)];
assert(E.isWin(hz('123w 456w 789w 234t 5t', 1), 'hongzhong'));
assert(E.isWin(hz('123w 456w 78w 234t 5t', 2), 'hongzhong'));
assert(E.isWin(hz('1133w 5577t 2244b 9b', 1), 'hongzhong'));
assert(E.isWin(hz('89w 456w 777t 11b', 4 - 3).concat(T('234b')), 'hongzhong'));
assert(!E.isWin(hz('147w 147t 147b 2369w', 1), 'hongzhong'));
assert.deepEqual(E.waits(T('123w 456w 789w 23t 55t'), 'sichuan', 'b').map(E.toStr), ['1t', '4t']);

// Codex 审查发现的：碰了三张、手里还有第四张，不能算听第五张（种子 138937）
assert.deepEqual(E.waits(T('5t'), 'sichuan', 'b', [M('peng','5t'),M('peng','1t'),M('peng','4t'),M('peng','6t')]), []);
assert.deepEqual(E.waits(T('5t 789t'), 'sichuan', 'b', [M('peng','6t'),M('peng','1t'),M('peng','4t')]).map(E.toStr), ['5t']);
// 红中自己也是听的牌
assert(E.waits(T('123w 456w 789w 23t 55t'), 'hongzhong', null).includes(27));

// —— 固定局面：平胡 杠上花的分（表里写 6 / 7，含杠分）
async function flower(kind) {
  const h = new E.Hand({ rule: 'sichuan', seed: 1, dealer: 0, names: ['a','b','c','d'], agents: Array(4).fill({ ask: async (k, v, o) => k === 'onTurn' ? (o.canHu ? { action: 'hu' } : o.gang.length ? { action: 'gang', tile: o.gang[0] } : { action: 'discard', tile: o.discard[0] }) : (o.includes('gang') ? 'gang' : 'pass') }) });
  const P = h.players; P.forEach(p => { p.missing = 'b'; });
  P[1].hand = T('147w 258w 369w 1479t'); P[2].hand = T('147w 258w 369w 1479t'); P[3].hand = T('147w 258w 369w 1479t');
  if (kind === 'an') P[0].hand = T('5555w 123t 456t 78t 99t');
  if (kind === 'ba') { P[0].hand = T('5w 123t 456t 78t 99t'); P[0].melds = [M('peng', '5w')]; }
  if (kind === 'dian') { P[0].hand = T('555w 123t 456t 78t 99t'); P[1].hand = T('5w 13579w 2468w 1579t'); P[1].missing = 'w'; h.turn = 1; P[1].hand = T('5w 1379t 1379t 2468t 2t'); }
  h.wall = T('9t 1b 1b'); h.phase = 'play'; h.drawn = null;
  const orig = h.huSelf.bind(h); h.huSelf = async p => { await orig(p); throw 'stop'; };
  try { await h.loop(); } catch (e) { if (e !== 'stop') throw e; }
  return P.map(p => p.delta);
}
(async () => {
  assert.deepEqual(await flower('ba'), [18, -6, -6, -6]);
  assert.deepEqual(await flower('an'), [21, -7, -7, -7]);
  assert.deepEqual(await flower('dian'), [17, -17, 0, 0]); // 5×3 + 点杠2，点杠的人承包
  {
    const h = new E.Hand({ rule: 'sichuan', seed: 138937, dealer: 0, names: ['a','b','c','d'], agents: Array(4).fill({ ask: async (k, v, o) => E.Basic[k](v, o) }) });
    await h.play();
    assert(!h.ledger.some(l => l.amt === 16 && l.why === '查叫'), '第五张五条又冒出来了');
    assert.equal(h.players[1].end, '没叫');
  }
  // —— 大量随机对局：分数守恒、牌不多不少
  for (const rule of ['sichuan', 'hongzhong']) {
    const st = {}; let faults = 0;
    for (let s = 0; s < 3000; s++) {
      const answers = {}, hus = [];
      const mk = replay => new E.Hand({ rule, seed: s * 7 + 1, dealer: s % 4, names: ['a','b','c','d'], replay, haidi: s % 2 === 0,
        agents: Array(4).fill({ ask: async (k, v, o) => E.Basic[k](v, o) }), onAnswer: (i, a) => { answers[i] = a; }, onEvent: (t, d) => { if (t === 'fault') faults++; if (t === 'hu') hus.push(d.tile); } });
      const h = mk({}); const r = await h.play();
      assert.equal(r.deltas.reduce((a, b) => a + b), 0);
      h.players.forEach(p => (p.waits || []).forEach(t => { const own = p.hand.filter(x => x === t).length + p.melds.reduce((n, m) => n + (m.tile === t ? (m.type === 'peng' ? 3 : 4) : 0), 0); assert(own < 4, '听了第五张 ' + s); }));
      const all = Array(28).fill(0); const add = (t, n = 1) => { all[t] += n; };
      h.wall.forEach(t => add(t)); (h.codes ? h.codes.tiles : []).forEach(t => add(t));
      h.players.forEach(p => { p.hand.forEach(t => add(t)); p.discards.forEach(t => add(t)); p.melds.forEach(m => add(m.tile, m.type === 'peng' ? 3 : 4)); });
      hus.forEach(t => add(t)); // 抢杠/点炮的那张只算一次
      const bad = all.slice(0, rule === 'hongzhong' ? 28 : 27).filter(n => n !== 4).length;
      assert(!bad, `tiles ${rule} ${s} ${all}`);
      if (s < 100) { const cut = Object.fromEntries(Object.entries(answers).filter(([i]) => i < 30)); const r2 = await mk(cut).play(); assert.deepEqual(r2, r); }
      h.ledger.forEach(l => { const k = l.why.split(' ')[0]; st[k] = (st[k] || 0) + 1; }); st[r.reason] = (st[r.reason] || 0) + 1;
    }
    console.log(rule, st, 'faults', faults); assert.equal(faults, 0);
  }
  console.log('ALL OK');
})().catch(e => { console.error(e); process.exit(1); });
