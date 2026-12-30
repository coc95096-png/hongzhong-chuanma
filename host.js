// 把所有 AI 写的 JS（包括 Claude 自己的）都关进 Worker 里跑：看不到牌桌，联不了网，卡住就掐掉重来。
(function () {
  const PRE = `var __bot=null;self.registerBot=function(b){__bot=b};
["fetch","XMLHttpRequest","WebSocket","EventSource","importScripts","indexedDB","BroadcastChannel","Worker","caches"].forEach(function(k){try{Object.defineProperty(self,k,{value:undefined})}catch(e){}});
self.onmessage=function(e){var d=e.data;Promise.resolve().then(function(){return __bot[d.kind](d.view,d.options)}).then(function(r){self.postMessage({id:d.id,r:r===undefined?null:JSON.parse(JSON.stringify(r))})}).catch(function(x){self.postMessage({id:d.id,err:String(x&&x.message||x)})})};
`;
  const POST = `
;self.postMessage({ready:true,ok:!!__bot,miss:__bot?["exchange","chooseMissing","onTurn","onReact"].filter(function(k){return typeof __bot[k]!=="function"}):[]});`;
  const LIMIT = 1500;

  // 从 AI 的回复里取出代码（带 \`\`\` 也行）
  function cleanCode(s) {
    const blocks = [...s.matchAll(/```[a-zA-Z]*\s*\n([\s\S]*?)```/g)].map(m => m[1]);
    const pick = blocks.filter(b => b.includes('registerBot')).sort((a, b) => b.length - a.length)[0];
    return (pick || s.replace(/^\s*```[a-zA-Z]*\s*$/gm, '')).trim();
  }

  // 一个 Worker 从开到关只有一条出路：kill。它会停掉 Worker、清掉所有计时器，
  // 并让每个还在等的请求立刻得到“失败”，裁判好换普通电脑代打。下次再问会重新开一个。
  class WorkerBot {
    constructor(code, limit = LIMIT, bootLimit = 4000) { this.code = code; this.limit = limit; this.bootLimit = bootLimit; this.seq = 0; this.pend = new Map(); this.life = null; this.boot = null; }
    start() {
      if (this.boot) return this.boot;
      const l = this.life = { up: false }, mine = () => this.life === l;
      this.boot = new Promise((ok, no) => { l.ok = ok; l.no = no; });
      this.boot.catch(() => {});
      const boot = this.boot;
      try {
        l.url = URL.createObjectURL(new Blob([PRE, this.code, POST], { type: 'text/javascript' }));
        l.timer = setTimeout(() => { if (mine()) this.kill(new Error(`代码启动太慢，超过 ${this.bootLimit / 1000} 秒`)); }, this.bootLimit);
        const w = l.w = new Worker(l.url);
        w.onmessage = e => { if (mine()) this.hear(l, e.data); };
        w.onerror = e => { if (e.preventDefault) e.preventDefault(); if (mine()) this.kill(new Error((l.up ? '程序中途崩了：' : '代码有错误：') + (e.message || '无法运行'))); };
        w.onmessageerror = () => { if (mine()) this.kill(new Error('程序回了读不懂的消息')); };
      } catch (e) { this.kill(new Error('隔离间开不起来：' + (e && e.message || e))); }
      return boot;
    }
    hear(l, d) {
      if (!d || typeof d !== 'object') return;
      if (d.ready) {
        if (l.up) return;
        if (!d.ok) return this.kill(new Error('代码里没有调用 registerBot({...})'));
        if (d.miss && d.miss.length) return this.kill(new Error('缺少函数：' + d.miss.join('、')));
        clearTimeout(l.timer); URL.revokeObjectURL(l.url); l.up = true; return l.ok();
      }
      const p = this.pend.get(d.id); if (!p) return;
      this.pend.delete(d.id); clearTimeout(p.timer);
      'err' in d ? p.no(new Error(String(d.err))) : p.ok(d.r);
    }
    async ask(kind, view, options) {
      await this.start();
      if (!this.life) throw new Error('程序刚被停掉');
      return new Promise((ok, no) => {
        const id = ++this.seq;
        const timer = setTimeout(() => this.kill(new Error(`想太久了，超过 ${this.limit / 1000} 秒`)), this.limit);
        this.pend.set(id, { ok, no, timer });
        try { this.life.w.postMessage({ id, kind, view, options }); } catch (e) { this.pend.delete(id); clearTimeout(timer); no(e); }
      });
    }
    kill(err) {
      const l = this.life, all = [...this.pend.values()];
      this.life = null; this.boot = null; this.pend.clear();
      if (l) { clearTimeout(l.timer); if (l.w) l.w.terminate(); if (l.url) URL.revokeObjectURL(l.url); if (!l.up) l.no(err); }
      all.forEach(p => { clearTimeout(p.timer); p.no(err); });
    }
    stop() { this.kill(new Error('程序被停掉了')); }
  }

  // 只给“普通电脑”用：它是裁判自带的补位玩家
  const localAgent = b => ({ ask: async (k, v, o) => b[k](v, o), stop() {} });

  window.Host = { WorkerBot, cleanCode, builtin: window.BOT_SRC || {}, localAgent };
})();
