// 联网开一次，然后断网重开、打牌
const { chromium, devices } = require('playwright'), http = require('http'), fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..'), T = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.webmanifest': 'application/manifest+json', '.woff2': 'font/woff2', '.png': 'image/png' };
(async () => {
  const srv = http.createServer((q, r) => { const u = q.url.split('?')[0], f = path.join(root, u === '/' ? 'index.html' : u); if (!fs.existsSync(f)) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'content-type': T[path.extname(f)] || 'text/plain' }); r.end(fs.readFileSync(f)); }).listen(0);
  const url = `http://localhost:${srv.address().port}/`, b = await chromium.launch(), c = await b.newContext({ ...devices['iPhone 13'], defaultBrowserType: undefined });
  let p = await c.newPage(); const errs = [];
  await p.goto(url); await p.waitForSelector('#pwa:not([hidden])', { timeout: 10000 }); await p.close();
  srv.closeAllConnections(); srv.close(); await c.setOffline(true); // 服务器关掉，网也断掉
  p = await c.newPage(); p.on('pageerror', e => errs.push(e.message));
  await p.goto(url); await p.waitForTimeout(500);
  const fonts = await p.evaluate(async () => { await document.fonts.ready; return [...document.fonts].map(f => f.family + ' ' + f.status); });
  await p.click('#start'); await p.waitForSelector('[data-a=swap]'); await p.click('[data-a=swap]'); await p.waitForSelector('[data-a^=miss]'); await p.click('#bar .yes');
  await p.waitForFunction(() => document.querySelectorAll('.river .tile').length > 0 || document.querySelector('[data-a]') || /该你出牌|先打掉/.test(document.getElementById('bar').textContent), null, { timeout: 10000 });
  console.log('断网能开能打', await p.evaluate(() => (document.querySelector('.p0 .chip.z') ? '我坐庄' : '别家坐庄')), fonts, '报错', errs); if (process.argv[2]) await p.screenshot({ path: process.argv[2] });
  await b.close(); process.exit(errs.length ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
