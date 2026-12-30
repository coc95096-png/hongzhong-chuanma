// 隔离间的故障恢复：不管怎么崩，请求都要有结果、计时器要清、下一次还能用
const { chromium } = require('playwright'), fs = require('fs'), path = require('path');
const read = f => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
(async () => {
  const b = await chromium.launch(), p = await b.newPage(), errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.setContent('<p>x</p>'); await p.addScriptTag({ content: read('host.js') });
  const out = await p.evaluate(async () => {
    const mk = (turn, extra = '') => `${extra};registerBot({exchange(){return 1},chooseMissing(){return "w"},onTurn(s,o){${turn}},onReact(){return "pass"}})`;
    // 数还没清掉的计时器
    const live = new Set(), st = window.setTimeout, ct = window.clearTimeout;
    window.setTimeout = (f, ms) => { const id = st(() => { live.delete(id); f(); }, ms); live.add(id); return id; };
    window.clearTimeout = id => { live.delete(id); ct(id); };
    const settle = (pr, ms = 2500) => Promise.race([pr.then(v => 'ok:' + JSON.stringify(v), e => 'err:' + e.message), new Promise(r => st(() => r('卡住'), ms))]);
    const rows = [];
    const check = (name, got, re, bot) => { const clean = !bot || (bot.pend.size === 0 && live.size === 0); rows.push([name, got, re.test(got) && clean, clean ? '' : `残留 请求${bot.pend.size} 计时器${live.size}`]); };
    const B = (c, l = 400, bl = 800) => new Host.WorkerBot(c, l, bl);
    let x = B(mk('return 5')); check('正常', await settle(x.ask('onTurn')), /^ok:5$/, x); x.stop();
    x = B(mk('throw new Error("炸")')); check('函数里报错', await settle(x.ask('onTurn')), /^err:炸/, x); check('报错后还能用', await settle(x.ask('chooseMissing')), /^ok:"w"/, x); x.stop();
    x = B(mk('setTimeout(()=>{throw new Error("后台炸")},20);return new Promise(()=>{})')); let t = performance.now(); let r = await settle(x.ask('onTurn')); check('等待时后台崩溃', r, /^err:程序中途崩了/, x); check('不用等到超时', (performance.now() - t < 350) + '', /true/); check('崩溃后重开', await settle(x.ask('chooseMissing')), /^ok:"w"/, x); x.stop();
    x = B(mk('return new Promise(()=>{})')); check('永远不回', await settle(x.ask('onTurn')), /^err:想太久/, x); check('超时后重开', await settle(x.ask('chooseMissing')), /^ok/, x); x.stop();
    x = B(mk('while(1);')); check('死循环', await settle(x.ask('onTurn')), /^err:想太久/, x); x.stop();
    x = B(mk('return new Promise(()=>{})')); await x.start(); let ps = [1, 2, 3].map(() => settle(x.ask('onTurn'))); await new Promise(r => st(r, 60)); x.stop(); r = await Promise.all(ps); check('三个请求时被停', r.join('|'), /^(err:程序被停掉了\|?){3}$/, x);
    x = B(mk('setTimeout(()=>{throw 1},30);return new Promise(()=>{})')); await x.start(); r = await Promise.all([1, 2, 3].map(() => settle(x.ask('onTurn')))); check('三个请求时崩溃', r.join('|'), /^(err:程序中途崩了[^|]*\|?){3}$/, x); x.stop();
    x = B(mk('return 1')); let q = settle(x.ask('onTurn')); x.stop(); check('启动到一半被停', await q, /^err:/, x); check('停完再问', await settle(x.ask('onTurn')), /^ok:1/, x); x.stop();
    x = B('while(1);'); check('启动死循环', await settle(x.ask('onTurn')), /^err:代码启动太慢/, x); x.stop();
    x = B(mk('return 1', 'while(1)')); q = settle(x.start()); x.stop(); x.code = mk('return 2'); const q2 = settle(x.ask('onTurn')); await new Promise(r => st(r, 900)); check('旧的启动计时器不误杀新的', (await q).slice(0, 4) + await q2 + await settle(x.ask('onTurn')), /^err:ok:2ok:2$/, x); x.stop();
    x = B('registerBot({'); check('语法错', await settle(x.ask('onTurn')), /^err:代码有错误/, x);
    x = B('1'); check('没注册', await settle(x.start()), /没有调用/, x);
    x = B('registerBot({onTurn(){}})'); check('缺函数', await settle(x.start()), /缺少函数/, x);
    x = B(mk('postMessage(null);postMessage("x");postMessage({id:999,r:1});return 3')); check('乱发消息', await settle(x.ask('onTurn')), /^ok:3/, x); x.stop();
    x = B(mk('const a={};a.a=a;return a')); check('回不能转的东西', await settle(x.ask('onTurn')), /^err:/, x); x.stop();
    x = B(mk('return typeof fetch+typeof WebSocket+typeof importScripts+typeof document')); check('联不了网看不到页面', await settle(x.ask('onTurn')), /undefinedundefinedundefinedundefined/, x); x.stop(); x.stop();
    const W = window.Worker; window.Worker = function () { throw new Error('禁用'); }; x = B(mk('return 1')); check('浏览器不给开', await settle(x.ask('onTurn')), /^err:隔离间开不起来/, x); window.Worker = W; check('恢复后能用', await settle(x.ask('onTurn')), /^ok:1/, x); x.stop();
    return rows;
  });
  const bad = out.filter(r => !r[2]); bad.forEach(r => console.log('不对', r)); console.log(`隔离间故障 ${out.length} 项，${bad.length ? bad.length + ' 项不对' : 'ALL OK'}，页面报错`, errs);
  await b.close(); process.exit(bad.length || errs.length ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
