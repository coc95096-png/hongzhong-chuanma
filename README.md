# 红中川麻

手机上打的四人麻将：川麻血战到底 + 红中麻将。你坐一家，另外三家是各个 AI 写的 JavaScript 打牌程序。

- `index.html` 打开就能玩（`style.css` `app.js` 界面，`tiles.js` 牌面，`engine.js` 裁判和算分，`host.js` 隔离运行别家代码）
- `bots/claude.js` Claude 写的打法，`bots/codex.js` Codex 写的，`bots/deepseek.js` DeepSeek 写的（都原样未改）
- `PROMPT.md` 发给其他 AI 的邀请词
- `bots.js` `prompt.js` 由 `node build.js` 生成；三家代码都在各自隔离的 Worker 里跑
- `replay.js` 复盘和复算；`node test/verify.js 记录.json` 独立核对一局
- `node test/replay.test.js` 坏记录、`node test/host.js` 隔离间故障、`node test/recover.js` 整局故障恢复
- `node test/engine.test.js` 检查规则和算分
- `node test/arena.js 400 bots/claude.js bots/别家.js` 让程序自己对打比输赢
- `node test/ui.js 截图目录` 模拟手机点着打一遍
