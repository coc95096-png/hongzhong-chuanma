// 独立核对一局：node test/verify.js 记录.json（记录从游戏“复盘 → 复制对局记录”拿）
const rec = JSON.parse(require('fs').readFileSync(process.argv[2], 'utf8')), R = require('../replay.js');
R.run(rec, rec.seats).then(r => { r.steps.forEach((s, i) => console.log(i + 1, s.text)); console.log('\n得分', rec.deltas.join(' / ')); console.log(r.ok ? '通过：' : '不通过：', r.say); process.exit(r.ok ? 0 : 1); });
