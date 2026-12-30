// 复算的异常输入测试：每一种坏记录都要被认出来，而且指出是哪一项坏了
const E = require('../engine.js'), R = require('../replay.js'), assert = require('assert');
const copy = x => JSON.parse(JSON.stringify(x));
async function record(rule, seed, dealer, flaky) {
  const rec = { f: 2, v: E.VERSION, rule, seed, dealer, haidi: seed % 2 === 0, seats: ['me', 'claude', 'codex', 'deepseek'], codes: ['human', 'a', 'b', 'c'], salt: 'ab'.repeat(16), answers: {}, src: {} };
  rec.hash = await R.hash(rec);
  let n = 0;
  const h = new E.Hand({ rule, seed, dealer, haidi: rec.haidi, names: rec.seats,
    agents: rec.seats.map((_, i) => ({ ask: async (k, v, o) => { if (flaky && i === 2 && ++n % 4 === 0) { if (n % 8) throw new Error('崩了'); return { action: 'fly' }; } const a = E.Basic[k](v, o); return k === 'onTurn' ? { ...a, 多余字段: 1 } : a; } })),
    onAnswer: (id, a, m) => { rec.answers[id] = a; rec.src[id] = { seat: m.seat, kind: m.kind, by: m.sub ? 'basic' : rec.seats[m.seat], ...(m.sub ? { sub: true, why: m.why } : {}) }; } });
  rec.deltas = (await h.play()).deltas;
  return copy(rec);
}
(async () => {
  let n = 0;
  const expect = async (name, rec, want) => { // want: 三项的 true/false/null
    const r = await R.run(rec, null); n++;
    const got = [r.checks.wall.ok, r.checks.acts.ok, r.checks.score.ok];
    assert.deepEqual(got, want, `${name}: ${JSON.stringify(got)} ${r.say}`);
    assert.equal(r.ok, want[0] !== false && want[1] === true && want[2] === true, name);
    return r;
  };
  for (const rule of ['sichuan', 'hongzhong']) for (let s = 1; s <= 40; s++) {
    const good = await record(rule, s * 977, s % 4, s % 2), ids = Object.keys(good.answers), last = ids.length - 1;
    const r = await expect('原样', good, [true, true, true]);
    const asked = Object.values(good.src).filter(x => x.seat === 2).length, want = s % 2 ? Object.values(good.src).filter(x => x.sub).length : 0;
    assert.equal(want, s % 2 ? Math.floor(asked / 4) : 0, `${rule} ${s}: 问了 ${asked} 次，代打 ${want}`);
    assert.equal(r.subs.length, want);
    if (want) { assert(r.steps.some(x => /由普通电脑代打：/.test(x.text))); }
    assert(!JSON.stringify(good.answers).includes('多余字段'), '多余字段不该存进去');
    const edit = f => { const x = copy(good); f(x); return x; };
    const turn = ids.find(i => good.src[i].kind === 'onTurn'), mid = ids[(ids.length / 2) | 0];
    // 操作：不合规、遗漏、多余、格式怪
    for (const [name, v] of [['null', null], ['字符串', 'x'], ['数字', 7], ['空对象', {}], ['空数组', []], ['打没有的牌', { action: 'discard', tile: '0w' }], ['乱喊胡', { action: 'hu', tile: 1 }], ['牌写成数组', { action: 'discard', tile: [good.answers[turn].tile] }], ['杠不存在的牌', { action: 'gang', tile: 'zz' }]]) {
      if (name === '乱喊胡' && good.answers[turn].action === 'hu') continue;
      await expect('操作 ' + name, edit(x => { x.answers[turn] = v; }), [true, false, null]);
    }
    for (const i of [ids[0], mid, ids[last]]) { await expect('遗漏 ' + i, edit(x => { delete x.answers[i]; delete x.src[i]; }), [true, false, null]); await expect('整条改坏 ' + i, edit(x => { x.answers[i] = { action: 'fly' }; }), [true, false, null]); }
    for (const k of [String(ids.length), '99999', 'abc', '-1', '01', '1.5', ' 3']) await expect('多余 ' + k, edit(x => { x.answers[k] = 'pass'; }), [true, false, null]);
    if (rule === 'sichuan') { await expect('换牌套数组', edit(x => { x.answers[0] = x.answers[0].map(t => [t]); }), [true, false, null]); await expect('换两张', edit(x => { x.answers[0].pop(); }), [true, false, null]); }
    // 来源
    await expect('来源缺', edit(x => { delete x.src[mid]; }), [true, false, null]);
    await expect('来源张冠李戴', edit(x => { x.src[mid].seat = (x.src[mid].seat + 1) % 4; }), [true, false, null]);
    await expect('来源冒名', edit(x => { x.src[mid].by = 'gemini'; }), [true, false, null]);
    await expect('来源多', edit(x => { x.src['99999'] = { seat: 0, kind: 'onTurn', by: 'me' }; }), [true, false, null]);
    // 得分
    await expect('改分', edit(x => { x.deltas[0] += 5; x.deltas[1] -= 5; }), [true, true, false]);
    // 开局承诺：每一项前提都要管到
    for (const f of [x => { x.salt = 'cd'.repeat(16); }, x => { x.hash = '0'.repeat(64); }, x => { x.codes[1] = 'z'; }, x => { x.seats[3] = 'pc3'; }]) { const r = await R.run(edit(f)); n++; assert.equal(r.checks.wall.ok, false); assert.equal(r.ok, false); }
    for (const f of [x => { x.seed++; }, x => { x.dealer = (x.dealer + 1) % 4; }, x => { x.haidi = !x.haidi; }, x => { x.rule = x.rule === 'sichuan' ? 'hongzhong' : 'sichuan'; }]) { const r = await R.run(edit(f)); n++; assert.equal(r.checks.wall.ok, false); assert.equal(r.ok, false); }
    // 没有指纹、旧格式
    await expect('没指纹', edit(x => { x.hash = ''; }), [null, true, true]);
    const old = edit(x => { delete x.f; delete x.src; delete x.codes; }); old.hash = await R.hash(old); await expect('旧格式', old, [true, true, true]);
  }
  const g = await record('sichuan', 5, 0);
  for (const x of [null, 3, 'x', [], {}, { ...g, answers: [] }, { ...g, answers: null }, { ...g, deltas: [1, 2] }, { ...g, seed: '5' }, { ...g, seed: -1 }, { ...g, dealer: 4 }, { ...g, seats: ['me'] }, { ...g, rule: 'x' }, { ...g, f: 9 }, { ...g, src: null }]) { const r = await R.run(x); n++; assert.equal(r.ok, false); }
  assert.equal((await R.run({ ...g, v: 1 })).ok, false);
  // 牌局中途续打：好存档接着打，坏存档报错而不是带病打完
  const Hand = (replay, strict) => new E.Hand({ rule: g.rule, seed: g.seed, dealer: g.dealer, haidi: g.haidi, names: g.seats, replay, strict, agents: Array(4).fill({ ask: async (k, v, o) => E.Basic[k](v, o) }) });
  const half = Object.fromEntries(Object.entries(g.answers).slice(0, 20));
  assert.deepEqual((await Hand(half).play()).deltas, g.deltas);
  await assert.rejects(Hand({ ...half, 10: { action: 'discard', tile: 'zz' } }).play(), e => e.replay === 'illegal');
  await assert.rejects(Hand({ ...half, 0: null }).play(), e => e.replay === 'illegal');
  console.log(`复算异常输入 ${n} 项 ALL OK`);
})().catch(e => { console.error(e); process.exit(1); });
