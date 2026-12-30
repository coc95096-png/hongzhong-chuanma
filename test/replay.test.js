// 复算的异常输入测试：每一种坏记录都要被认出来，而且指出是哪一项坏了
const E = require('../engine.js'), R = require('../replay.js'), assert = require('assert');
const copy = x => JSON.parse(JSON.stringify(x));
const A = 'a'.repeat(64), B = 'b'.repeat(64), C = 'c'.repeat(64), D = 'd'.repeat(64);
async function record(rule, seed, dealer, flaky, seats = ['me', 'claude', 'codex', 'deepseek'], codes = ['human', A, B, C], f = 3) {
  const rec = { f, v: E.VERSION, rule, seed, dealer, haidi: seed % 2 === 0, seats, codes, salt: 'ab'.repeat(16), answers: {}, src: {} };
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
  const expect = async (name, rec, want) => { // want: 开局、操作、得分、选手；选手不写就是：操作没过为 null，否则 true
    const r = await R.run(rec, null); n++;
    if (want.length === 3) want = [...want, want[1] ? true : null];
    const got = ['wall', 'acts', 'score', 'who'].map(k => r.checks[k].ok);
    assert.deepEqual(got, want, `${name}: ${JSON.stringify(got)} ${r.say}`);
    assert.equal(r.ok, want[0] !== false && want[1] === true && want[2] === true && want[3] !== false, name);
    // 说法不能自相矛盾
    const all = r.say + Object.values(r.checks).map(c => c.say).join();
    if (r.swaps.length) assert(!/都通过|没换过|没有中途换/.test(all), name + all);
    if (r.checks.who.ok === true) assert(!/换了程序|换过/.test(all), name + all);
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
    const W = [true, true, true, false], src = (name, f, re) => expect('来源 ' + name, edit(f), W).then(r => { if (re) assert(re.test(r.checks.who.say), name + r.checks.who.say); });
    await src('缺', x => { delete x.src[mid]; }, /缺来源/);
    await src('张冠李戴', x => { x.src[mid].seat = (x.src[mid].seat + 1) % 4; });
    await src('种类不对', x => { x.src[mid].kind = 'exchange2'; });
    await src('冒名', x => { x.src[mid].by = 'gemini'; });
    await src('多', x => { x.src['99999'] = { seat: 0, kind: 'onTurn', by: 'me' }; }, /多出 1 条/);
    for (const v of [null, 1, 'x', [], {}]) await src('格式 ' + JSON.stringify(v), x => { x.src[mid] = v; });
    const own = ids.find(i => good.src[i].seat === 1);
    if (own) {
      for (const v of ['1', true, null, 1.5]) await src('座位类型', x => { x.src[own].seat = v; });
      for (const v of [null, 7, ['claude'], '', 'basic', 'pc1', 'me', 'Claude']) await src('出牌人 ' + v, x => { x.src[own].by = v; });
      for (const v of [false, 1, 'true', null]) { await src('代打类型', x => { Object.assign(x.src[own], { sub: v, why: 'x', by: 'basic' }); }); await src('换代码类型', x => { Object.assign(x.src[own], { swap: v, code: D }); }); }
      for (const v of [undefined, '', 5, 'x'.repeat(161)]) await src('代打原因', x => { Object.assign(x.src[own], { sub: true, why: v, by: 'basic' }); });
      await src('没代打却写原因', x => { x.src[own].why = 'x'; }); await src('多余字段', x => { x.src[own].x = 1; });
      await src('代打却写本人', x => { Object.assign(x.src[own], { sub: true, why: 'x' }); }, /代打的不是普通电脑/);
      // 换代码
      const from = edit(x => { for (const i of ids) if (+i >= +own && x.src[i].seat === 1) { x.src[i].swap = true; x.src[i].code = D; } });
      const sw = await expect('换代码', from, W); assert.deepEqual(sw.swaps, [{ id: +own, seat: 1, code: D }]); assert(sw.checks.who.say.includes(D)); assert(/中途换过程序/.test(sw.say)); assert(sw.steps.some(x => /换了程序/.test(x.text)));
      await src('换了没记指纹', x => { x.src[own].swap = true; }, /没记新指纹/); await src('指纹没变', x => { Object.assign(x.src[own], { swap: true, code: A }); }, /和开局一样/);
      for (const v of ['z', D.toUpperCase(), '', null, 3]) await src('新指纹格式', x => { Object.assign(x.src[own], { swap: true, code: v }); });
      await src('有指纹没标换', x => { x.src[own].code = D; });
      await src('换成电脑却写本人', x => { Object.assign(x.src[own], { swap: true, code: 'basic' }); }); await src('换成电脑', x => { Object.assign(x.src[own], { swap: true, code: 'basic', by: 'pc1' }); }, /换成普通电脑/);
    }
    const mineId = ids.find(i => good.src[i].seat === 0); if (mineId) await src('人换代码', x => { Object.assign(x.src[mineId], { swap: true, code: D }); }, /没有代码可换/);
    // 得分
    await expect('改分', edit(x => { x.deltas[0] += 5; x.deltas[1] -= 5; }), [true, true, false]);
    // 开局承诺：每一项前提都要管到
    for (const f of [x => { x.salt = 'cd'.repeat(16); }, x => { x.hash = '0'.repeat(64); }, x => { x.codes[1] = D; }, x => { x.seats[3] = 'gemini'; }]) { const r = await R.run(edit(f)); n++; assert.equal(r.checks.wall.ok, false); assert.equal(r.ok, false); }
    for (const f of [x => { x.seed++; }, x => { x.dealer = (x.dealer + 1) % 4; }, x => { x.haidi = !x.haidi; }, x => { x.rule = x.rule === 'sichuan' ? 'hongzhong' : 'sichuan'; }]) { const r = await R.run(edit(f)); n++; assert.equal(r.checks.wall.ok, false); assert.equal(r.ok, false); }
    // 没有指纹、旧格式
    await expect('没指纹', edit(x => { x.hash = ''; }), [null, true, true]);
    const old = edit(x => { delete x.f; delete x.src; delete x.codes; }); old.hash = await R.hash(old); await expect('旧格式', old, [true, true, true, null]);
    const f2 = edit(x => { x.f = 2; }); await expect('改成老格式躲检查', f2, [false, true, true]); f2.hash = await R.hash(f2); await expect('上一版格式', f2, [true, true, true]);
    if (own) { f2.src[own].swap = true; await expect('上一版换代码', f2, W); }
    const noFp = edit(x => { x.codes = ['human', '', '', '']; }); noFp.hash = await R.hash(noFp); await expect('算不了代码指纹', noFp, [true, true, true, null]);
  }
  // 代打要真是普通电脑会打的那一步：把合规但不是它选的牌冒充成代打，必须抓住
  let forged = 0, honest = 0;
  for (const rule of ['sichuan', 'hongzhong']) for (let s = 1; s <= 25; s++) {
    const seats = ['me', 'claude', 'codex', 'pc3'], rec = { f: 3, v: E.VERSION, rule, seed: s * 31, dealer: s % 4, haidi: false, seats, codes: ['human', A, B, 'basic'], salt: 'ef'.repeat(16), answers: {}, src: {} }, odd = [];
    rec.hash = await R.hash(rec);
    const h = new E.Hand({ rule, seed: rec.seed, dealer: rec.dealer, names: seats, agents: seats.map((k, i) => ({ ask: async (kind, v, o) => { const a = E.Basic[kind](v, o); if (i !== 2 || kind !== 'onTurn' || a.action !== 'discard') return a; return { action: 'discard', tile: o.discard.find(t => t !== a.tile) || a.tile }; } })),
      onAnswer: (id, a, m) => { rec.answers[id] = a; rec.src[id] = { seat: m.seat, kind: m.kind, by: seats[m.seat] }; if (m.seat === 2 && m.kind === 'onTurn' && a.action === 'discard') odd.push(id); } });
    rec.deltas = (await h.play()).deltas;
    await expect('有电脑补位', copy(rec), [true, true, true]); honest++;
    for (const id of odd.slice(0, 4)) {
      const x = copy(rec); Object.assign(x.src[id], { by: 'basic', sub: true, why: '假装崩了' });
      const v = await R.run(x); n++; if (v.checks.who.ok === true) continue; // 手里全是同一种牌时两边打的一样
      assert(/不会这么打/.test(v.checks.who.say)); assert.equal(v.ok, false); forged++;
    }
    const sw = copy(rec); for (const i in sw.src) if (sw.src[i].seat === 2) Object.assign(sw.src[i], { by: 'pc2', swap: true, code: 'basic' });
    if (odd.length) { const v = await R.run(sw); n++; assert.equal(v.ok, false); assert(/不会这么打/.test(v.checks.who.say) || v.swaps.length); }
  }
  assert(forged > 100, '抓到的冒充太少：' + forged);
  const g = await record('sichuan', 5, 0);
  for (const c of [['human', A, B], ['basic', A, B, C], ['human', 'basic', B, C], ['human', 'z', B, C], ['human', 1, B, C], ['human', A.toUpperCase(), B, C]]) { const v = await R.run({ ...g, codes: c }); n++; assert.equal(v.checks.acts.ok, false); }
  for (const c of [['claude', 'me', 'codex', 'deepseek'], ['me', 'me', 'codex', 'deepseek'], ['me', 'gpt', 'codex', 'deepseek'], ['me', 'pc1', 'codex', 'deepseek']]) { const v = await R.run({ ...g, seats: c }); n++; assert.equal(v.checks.acts.ok, false); }
  for (const x of [null, 3, 'x', [], {}, { ...g, answers: [] }, { ...g, answers: null }, { ...g, deltas: [1, 2] }, { ...g, seed: '5' }, { ...g, seed: -1 }, { ...g, dealer: 4 }, { ...g, seats: ['me'] }, { ...g, rule: 'x' }, { ...g, f: 9 }, { ...g, src: null }]) { const r = await R.run(x); n++; assert.equal(r.ok, false); }
  assert.equal((await R.run({ ...g, v: 1 })).ok, false);
  // 牌局中途续打：好存档接着打，坏存档报错而不是带病打完
  const Hand = (replay, strict) => new E.Hand({ rule: g.rule, seed: g.seed, dealer: g.dealer, haidi: g.haidi, names: g.seats, replay, strict, agents: Array(4).fill({ ask: async (k, v, o) => E.Basic[k](v, o) }) });
  const half = Object.fromEntries(Object.entries(g.answers).slice(0, 20));
  assert.deepEqual((await Hand(half).play()).deltas, g.deltas);
  await assert.rejects(Hand({ ...half, 10: { action: 'discard', tile: 'zz' } }).play(), e => e.replay === 'illegal');
  await assert.rejects(Hand({ ...half, 0: null }).play(), e => e.replay === 'illegal');
  console.log(`复算异常输入 ${n} 项 ALL OK，其中冒充代打抓到 ${forged} 次`);
})().catch(e => { console.error(e); process.exit(1); });
