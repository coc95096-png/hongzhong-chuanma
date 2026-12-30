// 把 PROMPT.md 变成页面能直接用的 prompt.js：改了提示词后跑一次 node build.js
const fs = require('fs');
fs.writeFileSync(__dirname + '/prompt.js', '// 由 build.js 从 PROMPT.md 生成，别直接改\nwindow.PROMPT = ' + JSON.stringify(fs.readFileSync(__dirname + '/PROMPT.md', 'utf8')) + ';\n');
