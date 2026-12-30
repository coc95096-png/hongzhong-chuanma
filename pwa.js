// 装到主屏幕、断网也能玩。只在自己的网址上生效，放在别处打开时什么都不做。
(function () {
  if (!('serviceWorker' in navigator) || !/(^|\.)github\.io$|^localhost$/.test(location.hostname)) return;
  const m = document.createElement('link'); m.rel = 'manifest'; m.href = 'manifest.webmanifest'; document.head.append(m);
  const el = document.getElementById('pwa'), app = navigator.standalone || matchMedia('(display-mode: standalone)').matches;
  navigator.serviceWorker.register('sw.js').then(() => navigator.serviceWorker.ready).then(() => {
    if (app) return;
    el.textContent = '已经存好，断网也能玩。用 Safari 的“分享 → 添加到主屏幕”，以后点图标就开。'; el.hidden = false;
  }).catch(() => {});
})();
