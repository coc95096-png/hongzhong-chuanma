// 模拟 iPhone 真点着打：node test/ui.js [截图目录]
const { chromium, devices } = require('playwright'), http = require('http'), fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..'), out = process.argv[2] || '/tmp', part = process.argv[3] || 'all';
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' };
(async () => {
  const srv = http.createServer((q, r) => { const f = path.join(root, q.url === '/' ? 'index.html' : q.url.split('?')[0]); if (!fs.existsSync(f)) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'content-type': types[path.extname(f)] || 'text/plain' }); r.end(fs.readFileSync(f)); }).listen(0);
  const url = `http://localhost:${srv.address().port}/`;
  const b = await chromium.launch(); const errs = [];
  const iPhone = devices['iPhone 13'];
  const ctx = await b.newContext({ ...iPhone, defaultBrowserType: undefined, ...(process.env.LAND ? { viewport: { width: +(process.env.LAND_W || 750), height: +(process.env.LAND_H || 342) } } : {}) });
  const p = await ctx.newPage(); p.on('pageerror', e => errs.push(e.message)); p.on('console', m => m.type() === 'error' && errs.push(m.text()));
  await p.goto(url); await p.waitForTimeout(1500); await p.screenshot({ path: out + '/home.png' });
  if (part === 'codes' || part === 'all') {
  // 放一段 AI 代码：好的、坏的
  await p.click('[data-open=codes]'); await p.waitForTimeout(200); await p.screenshot({ path: out + '/codes.png' });
  await p.fill('#code-gemini', 'registerBot({ oops'); await p.click('.slot[data-k=gemini] .save'); await p.waitForTimeout(500);
  console.log('坏代码:', await p.textContent('.slot[data-k=gemini] .st'));
  await p.fill('#code-gemini', 'registerBot({name:"x",exchange(){while(true){}},chooseMissing(){return "w"},onTurn(s,o){return {action:"discard",tile:o.discard[0]}},onReact(){return "pass"}})'); await p.click('.slot[data-k=gemini] .save');
  await p.waitForFunction(() => !document.querySelector('.slot[data-k=gemini] .save').disabled, null, { timeout: 60000 });
  console.log('死循环代码:', await p.textContent('.slot[data-k=gemini] .st'), '|', await p.textContent('.slot[data-k=gemini] .er'));
  await p.fill('#code-deepseek', '好的，代码如下：\n```js\n' + fs.readFileSync(root + '/bots/claude.js', 'utf8') + '\n```\n祝你好运'); await p.click('.slot[data-k=deepseek] .save');
  await p.waitForFunction(() => !document.querySelector('.slot[data-k=deepseek] .save').disabled, null, { timeout: 60000 });
  console.log('好代码:', await p.textContent('.slot[data-k=deepseek] .st'));
  await p.click('.slot[data-k=gemini] .clr'); await p.click('#sheetClose');
  }
  await p.click('[data-open=settings]'); await p.click('.seg[data-k=speed] [data-v=fast]'); await p.click('#sheetClose');
  await p.screenshot({ path: out + '/home2.png' });
  for (const rule of ['sichuan', 'hongzhong'].filter(r => part === 'all' || r === part)) {
    await p.click(`[data-rule=${rule}]`); await p.click('#start'); if (await p.isVisible('#start')) await p.click('#start');
    let n = 0, shot = {}, reloaded = false;
    for (let hand = 0; hand < 3; hand++) {
      const t0 = Date.now();
      for (;;) {
        if (Date.now() - t0 > 180000) throw new Error('卡住了 ' + await p.textContent('#bar'));
        if (await p.isVisible('#next')) break;
        const acts = await p.$$eval('#bar .acts button:not([disabled])', l => l.map(x => x.dataset.a));
        const snap = async k => { if (!shot[k]) { shot[k] = 1; await p.waitForTimeout(250); await p.screenshot({ path: `${out}/${rule}-${k}.png` }); } };
        if (acts.includes('swap')) { await snap('swap'); await p.click('[data-a=swap]'); }
        else if (acts.some(a => a.startsWith('miss'))) { await snap('miss'); await p.click('#bar .yes'); }
        else if (acts.includes('hu')) { await snap('hu'); await p.click('[data-a=hu]'); }
        else if (acts.includes('pass')) { await snap('react'); await p.click(acts.includes('peng') && n % 2 ? '[data-a=peng]' : '[data-a=pass]').catch(() => {}); }
        else if (/该你出牌|先打掉|能胡/.test(await p.textContent('#bar').catch(() => ''))) {
          const l = await p.$$('#hand button:not(.off)'); n++;
          const x = l[(n * 7) % l.length]; await x.click().catch(() => {}); if (n > 12) await snap('turn');
          if (n === 9 && !reloaded) { reloaded = true; const a = await p.$$eval('#hand use', l => l.map(u => u.getAttribute('href')).sort().join()); await p.reload(); await p.waitForTimeout(1500); const c = await p.$$eval('#hand use', l => l.map(u => u.getAttribute('href')).sort().join()); console.log(rule, '刷新后接着打:', a === c); continue; }
          await p.click('[data-a=cut]', { timeout: 1500 }).catch(() => {});
        } else await p.waitForTimeout(40);
      }
      const over = await p.evaluate(() => document.documentElement.scrollWidth > innerWidth);
      if (hand === 0) { await p.waitForTimeout(300); await p.screenshot({ path: `${out}/${rule}-end.png` }); }
      console.log(rule, hand + 1, await p.textContent('#sheetTitle'), over ? '横向溢出!' : '');
      if (hand === 1) { // 复盘并核对
        await p.click('#toReplay'); await p.waitForSelector('#rpBoard .res');
        console.log(rule, '复盘:', await p.textContent('#rpCheck'), '| 共', await p.getAttribute('#rpAt', 'max'), '步');
        for (let i = 0; i < 12; i++) await p.click('#rpNext');
        await p.screenshot({ path: `${out}/${rule}-replay.png` });
        const rec = await p.evaluate(() => JSON.parse(localStorage.getItem('hzcm-hist'))[0]);
        fs.writeFileSync(`${out}/${rule}-rec.json`, JSON.stringify(rec));
        const bad = await p.evaluate(async r => { r.deltas = [9, -3, -3, -3]; const a = await Replay.run(r, r.seats); return a.ok + ' ' + a.say; }, rec); console.log(rule, '改过分数的记录:', bad);
        const f = await p.evaluate(() => (JSON.parse(localStorage.getItem('hzcm-faults')) || {})); console.log(rule, 'AI 出错记录:', JSON.stringify(f), 'Worker 数:', p.workers().length);
        await p.click('#sheetClose'); await p.click('[data-a=n]'); continue;
      }
      await p.click('#next');
    }
    await p.click('#quit');
  }
  console.log('页面报错:', errs); await b.close(); srv.close(); process.exit(errs.length ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
