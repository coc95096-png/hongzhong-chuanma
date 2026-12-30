// 真页面里的故障恢复：程序打到一半崩掉、存档改坏、中途换代码、旧存档接着打
const { chromium, devices } = require('playwright'), http = require('http'), fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..'), T = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' }, assert = require('assert');
const crash = 'let n=0;registerBot({exchange(s){throw new Error("换牌就炸")},chooseMissing(){return "w"},onTurn(s,o){if(++n%3===0){setTimeout(()=>{throw new Error("打到一半崩了")},5);return new Promise(()=>{})}return {action:"discard",tile:o.discard[0]}},onReact(){return "pass"}})';
(async () => {
  const srv = http.createServer((q, r) => { const f = path.join(root, q.url === '/' ? 'index.html' : q.url.split('?')[0]); if (!fs.existsSync(f)) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'content-type': T[path.extname(f)] || 'text/plain' }); r.end(fs.readFileSync(f)); }).listen(0);
  const url = `http://localhost:${srv.address().port}/`, b = await chromium.launch();
  const open = async codes => {
    const c = await b.newContext({ ...devices['iPhone 13'], defaultBrowserType: undefined, serviceWorkers: 'block' }), p = await c.newPage(); p.errs = []; p.on('pageerror', e => p.errs.push(e.message));
    await p.goto(url); await p.waitForTimeout(300);
    if (codes) { await p.evaluate(c => localStorage.setItem('hzcm-codes', JSON.stringify(c)), codes); await p.reload(); }
    await p.click('[data-open=settings]'); await p.click('.seg[data-k=speed] [data-v=fast]'); await p.click('#sheetClose'); await p.click('#start'); return p;
  };
  // 打到结束，或打到第 stop 次出牌
  const play = async (p, stop = 1e9) => {
    const t0 = Date.now(); let n = 0;
    while (Date.now() - t0 < 70000) {
      if (await p.isVisible('#next')) return true;
      const a = await p.$$eval('#bar .acts button:not([disabled])', l => l.map(x => x.dataset.a));
      if (a.includes('swap')) await p.click('[data-a=swap]'); else if (a.some(x => x.startsWith('miss'))) await p.click('#bar .yes');
      else if (a.includes('pass')) await p.click('[data-a=pass]').catch(() => {});
      else if (/该你出牌|先打掉|能胡/.test(await p.textContent('#bar').catch(() => ''))) { if (n++ >= stop) return false; const l = await p.$$('#hand button:not(.off)'); if (l.length) await l[n * 7 % l.length].click().catch(() => {}); await p.click('[data-a=cut]', { timeout: 600 }).catch(() => {}); }
      else await p.waitForTimeout(30);
    }
    throw new Error('卡住了 ' + await p.textContent('#bar'));
  };
  const last = p => p.evaluate(async () => { const r = JSON.parse(localStorage.getItem('hzcm-hist'))[0], x = await Replay.run(r, r.seats); return { r, ok: x.ok, say: x.say, checks: x.checks, subs: x.subs, notes: x.steps.map(s => s.text).filter(t => /代打|换了代码/.test(t)) }; });
  const jobs = {
    async 中途崩溃() {
      const p = await open({ codex: { code: crash, ok: true } }); await play(p); const x = await last(p), why = x.subs.map(s => s.why).join();
      assert(x.ok, x.say); assert(/换牌就炸/.test(why)); assert(/打到一半崩了/.test(why), why); assert(x.subs.every(s => s.seat === x.r.seats.indexOf('codex'))); assert(x.notes.length); assert.deepEqual(p.errs, []);
      await p.click('#toReplay'); await p.waitForSelector('.chk'); if (process.argv[2]) { await p.$eval('.chk', e => e.scrollIntoView()); await p.screenshot({ path: process.argv[2] }); }
      return `整局打完，代打 ${x.subs.length} 次都记下来了；${x.checks.who.say}`;
    },
    async 存档改坏() {
      const p = await open(); await play(p, 2); const tot = await p.evaluate(() => { const s = JSON.parse(localStorage.getItem('hzcm-sess')); const k = Object.keys(s.hand.answers).pop(); s.hand.answers[k] = { action: 'discard', tile: 'zz' }; s.totals = [7, -7, 0, 0]; localStorage.setItem('hzcm-sess', JSON.stringify(s)); return s.hand.seed; });
      await p.reload(); await p.waitForTimeout(900); if (await p.isVisible('#resume')) await p.click('#resume');
      await p.waitForFunction(() => /存档坏了/.test(document.getElementById('sheetTitle').textContent), null, { timeout: 5000 }); await p.click('#sheetClose');
      const s = await p.evaluate(() => JSON.parse(localStorage.getItem('hzcm-sess'))); assert.notEqual(s.hand.seed, tot); assert.deepEqual(s.totals, [7, -7, 0, 0]); await play(p); assert((await last(p)).ok); assert.deepEqual(p.errs, []); return '认出来、作废重发、总分没动，新一局打完了';
    },
    async 中途换代码() {
      const p = await open(); await play(p, 2); const mine = fs.readFileSync(root + '/bots/claude.js', 'utf8');
      await p.evaluate(c => localStorage.setItem('hzcm-codes', JSON.stringify({ codex: { code: c, ok: true } })), mine); await p.reload(); await p.waitForTimeout(900); if (await p.isVisible('#resume')) await p.click('#resume');
      await play(p); const x = await last(p); const fp = require('crypto').createHash('sha256').update(mine).digest('hex');
      assert(!x.ok); assert.deepEqual([x.checks.wall.ok, x.checks.acts.ok, x.checks.score.ok, x.checks.who.ok], [true, true, true, false], x.say); assert(x.checks.who.say.includes(fp), x.checks.who.say);
      assert(!/都通过|没换过|没有中途换/.test(x.say + Object.values(x.checks).map(c => c.say).join())); assert.deepEqual(p.errs, []);
      await p.click('#toReplay'); await p.waitForSelector('.chk'); if (process.argv[3]) { await p.$eval('#rpCheck', e => e.scrollIntoView({ block: 'center' })); await p.screenshot({ path: process.argv[3] }); }
      return x.say + ' ' + x.checks.who.say;
    },
    async 旧存档() {
      const p = await open(); await play(p, 2); await p.evaluate(() => { const s = JSON.parse(localStorage.getItem('hzcm-sess')); for (const k of ['f', 'v', 'rule', 'dealer', 'seats', 'codes', 'salt', 'src', 'hash']) delete s.hand[k]; localStorage.setItem('hzcm-sess', JSON.stringify(s)); });
      await p.reload(); await p.waitForTimeout(900); if (await p.isVisible('#resume')) await p.click('#resume'); await play(p); const x = await last(p); assert.equal(x.checks.wall.ok, null); assert(x.ok, x.say); assert.deepEqual(p.errs, []); return x.say;
    },
  };
  let bad = 0;
  await Promise.all(Object.entries(jobs).map(([k, f]) => f().then(s => console.log(k, '通过：', s), e => { bad++; console.log(k, '不通过：', e.stack.slice(0, 500)); })));
  await b.close(); srv.close(); process.exit(bad ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
