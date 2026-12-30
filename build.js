// 改了 PROMPT.md 或 bots/ 里的代码后跑一次 node build.js
// prompt.js：页面里的邀请词；bots.js：三家代码的原文，页面拿它去开隔离的 Worker，不在页面里执行
const fs = require('fs'), d = __dirname + '/';
const read = f => fs.readFileSync(d + f, 'utf8');
const str = s => JSON.stringify(s).replace(/</g, '\\u003c');
fs.writeFileSync(d + 'prompt.js', '// 由 build.js 从 PROMPT.md 生成，别直接改\nwindow.PROMPT = ' + str(read('PROMPT.md')) + ';\n');
fs.writeFileSync(d + 'bots.js', '// 由 build.js 从 bots/ 生成，别直接改\nwindow.BOT_SRC = {\n' + ['claude', 'codex', 'deepseek'].map(k => `  ${k}: ${str(read(`bots/${k}.js`))},`).join('\n') + '\n};\n');
