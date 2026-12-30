// 把别家 AI 写的 JS 关进 Worker 里跑：看不到牌桌，联不了网，卡住就掐掉重来。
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

  class WorkerBot {
    constructor(code) { this.code = code; this.seq = 0; this.pend = new Map(); }
    start() {
      if (this.boot) return this.boot;
      this.boot = new Promise((ok, no) => {
        const url = URL.createObjectURL(new Blob([PRE, this.code, POST], { type: 'text/javascript' }));
        const w = this.w = new Worker(url);
        const timer = setTimeout(() => { this.stop(); no(new Error('代码启动太慢，超过 4 秒')); }, 4000);
        w.onmessage = e => {
          const d = e.data;
          if (d.ready) {
            clearTimeout(timer); URL.revokeObjectURL(url);
            if (!d.ok) { this.stop(); return no(new Error('代码里没有调用 registerBot({...})')); }
            if (d.miss.length) { this.stop(); return no(new Error('缺少函数：' + d.miss.join('、'))); }
            return ok();
          }
          const p = this.pend.get(d.id); if (!p) return;
          this.pend.delete(d.id); clearTimeout(p.timer);
          'err' in d ? p.no(new Error(d.err)) : p.ok(d.r);
        };
        w.onerror = e => { e.preventDefault && e.preventDefault(); clearTimeout(timer); this.stop(); no(new Error('代码有错误：' + (e.message || '无法运行'))); };
      });
      this.boot.catch(() => {});
      return this.boot;
    }
    async ask(kind, view, options) {
      await this.start();
      return new Promise((ok, no) => {
        const id = ++this.seq;
        const timer = setTimeout(() => { const all = [...this.pend.values()]; this.stop(); all.forEach(p => { clearTimeout(p.timer); p.no(new Error('想太久了，超过 1.5 秒')); }); }, LIMIT);
        this.pend.set(id, { ok, no, timer });
        this.w.postMessage({ id, kind, view, options });
      });
    }
    stop() { if (this.w) this.w.terminate(); this.w = null; this.boot = null; this.pend = new Map(); }
  }

  // 自己写的程序直接在页面里跑
  const local = {};
  window.registerBot = b => { local[document.currentScript.dataset.id] = b; };
  const localAgent = b => ({ ask: async (k, v, o) => b[k](v, o), stop() {} });

  window.Host = { WorkerBot, cleanCode, local, localAgent };
})();
