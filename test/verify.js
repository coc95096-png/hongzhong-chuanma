// 独立核对一局：node test/verify.js 记录.json（记录从游戏“复盘 → 复制对局记录”拿）
const rec = JSON.parse(require('fs').readFileSync(process.argv[2], 'utf8')), R = require('../replay.js');
R.run(rec, rec.seats).then(r => { r.steps.forEach((s, i) => console.log(i + 1, s.text)); console.log('\n得分', rec.deltas.join(' / ')); for (const [k, n] of [['wall', '开局'], ['acts', '操作'], ['score', '得分'], ['who', '选手']]) console.log(n, r.checks[k].ok === null ? '没法查' : r.checks[k].ok ? '通过' : '不通过', r.checks[k].say); console.log(r.say); process.exit(r.ok ? 0 : 1); });
