# 红中川麻

手机上打的四人麻将：川麻血战到底 + 红中麻将。你坐一家，另外三家是各个 AI 写的 JavaScript 打牌程序。

- `index.html` 打开就能玩（`style.css` `app.js` 界面，`tiles.js` 牌面，`engine.js` 裁判和算分，`host.js` 隔离运行别家代码）
- `bots/claude.js` Claude 写的打法，`bots/codex.js` Codex 写的，`bots/deepseek.js` DeepSeek 写的（都原样未改）
- `PROMPT.md` 发给其他 AI 的邀请词；改了之后跑 `node build.js`
- `node test/engine.test.js` 检查规则和算分
- `node test/arena.js 400 bots/claude.js bots/别家.js` 让程序自己对打比输赢
- `node test/ui.js 截图目录` 模拟手机点着打一遍
