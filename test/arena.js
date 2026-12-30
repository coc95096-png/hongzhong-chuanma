// 让打牌程序自己对打：node test/arena.js [局数] [bots/a.js bots/b.js ...]；空位由普通电脑补
const fs = require('fs'), vm = require('vm'), path = require('path'), E = require('../engine.js');
const n = +process.argv[2] || 400, files = process.argv.slice(3);
const load = f => { let b; vm.runInNewContext(fs.readFileSync(f, 'utf8'), { registerBot: x => { b = x; }, console }); return b; };
(async () => {
  const bots = [0, 1, 2, 3].map(i => files[i] ? { name: path.basename(files[i], '.js'), b: load(files[i]) } : { name: '普通电脑' + i, b: E.Basic });
  for (const rule of ['sichuan', 'hongzhong']) {
    const sum = [0, 0, 0, 0], hu = [0, 0, 0, 0], err = [0, 0, 0, 0]; let worst = 0;
    for (let g = 0; g < n; g++) {
      const map = [0, 1, 2, 3].map(s => (s + g) % 4); // 轮流换座位
      const h = new E.Hand({ rule, seed: 9000 + (+process.env.SEED || 0) + (g >> 2), dealer: 0, names: map.map(i => bots[i].name),
        agents: map.map(i => ({ ask: async (k, v, o) => { const t = performance.now(); const r = bots[i].b[k](JSON.parse(JSON.stringify(v)), o && JSON.parse(JSON.stringify(o))); worst = Math.max(worst, performance.now() - t); return r && JSON.parse(JSON.stringify(r)); } })),
        onEvent: (t, d) => { if (t === 'fault') { err[map[d.seat]]++; if (err[map[d.seat]] < 3) console.log(d); } } });
      const r = await h.play();
      map.forEach((b, s) => { sum[b] += r.deltas[s]; if (h.players[s].hu) hu[b]++; });
    }
    console.log(rule, bots.map((b, i) => `${b.name}: 每局${(sum[i] / n).toFixed(2)} 胡${(hu[i] / n * 100).toFixed(0)}% 错${err[i]}`).join(' | '), '最慢', worst.toFixed(0) + 'ms');
  }
})();
