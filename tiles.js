// 牌面：全部用 SVG 画，不依赖图片。先注册成 <symbol>，用的时候引用。
(function () {
  const NUM = '一二三四五六七八九';
  const R = '#c8281e', G = '#1f7a45', B = '#1c4d8c', K = '#22262b';
  const dot = (x, y, r, c) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${c}"/><circle cx="${x}" cy="${y}" r="${r * .62}" fill="none" stroke="#fffdf4" stroke-width="${r * .16}"/><circle cx="${x}" cy="${y}" r="${r * .22}" fill="#fffdf4"/>`;
  const P = { // 筒：坐标基于 60×80
    1: [[30, 40, 19, 'one']],
    2: [[30, 22, 12, G], [30, 58, 12, B]],
    3: [[15, 17, 10, B], [30, 40, 10, R], [45, 63, 10, G]],
    4: [[17, 22, 11, B], [43, 22, 11, G], [17, 58, 11, G], [43, 58, 11, B]],
    5: [[15, 19, 10, B], [45, 19, 10, G], [30, 40, 10, R], [15, 61, 10, G], [45, 61, 10, B]],
    6: [[18, 17, 9.5, G], [42, 17, 9.5, G], [18, 42, 9.5, R], [42, 42, 9.5, R], [18, 64, 9.5, R], [42, 64, 9.5, R]],
    7: [[14, 13, 7.5, G], [30, 21, 7.5, G], [46, 29, 7.5, G], [19, 47, 8, R], [41, 47, 8, R], [19, 66, 8, R], [41, 66, 8, R]],
    8: [13, 31, 49, 67].flatMap(y => [[19, y, 8, B], [41, y, 8, B]]),
    9: [[16, G], [40, R], [64, B]].flatMap(([y, c]) => [13, 30, 47].map(x => [x, y, 8, c])),
  };
  const stick = (x, y, c, h = 20, rot = 0) => `<g transform="translate(${x} ${y}) rotate(${rot})" fill="${c}"><rect x="-3.4" y="${-h / 2}" width="6.8" height="${h}" rx="3.2"/><rect x="-4.6" y="${-h / 2}" width="9.2" height="4" rx="2"/><rect x="-4.6" y="-2" width="9.2" height="4" rx="2"/><rect x="-4.6" y="${h / 2 - 4}" width="9.2" height="4" rx="2"/><rect x="-.8" y="${-h / 2 + 4}" width="1.6" height="${h - 8}" fill="#fffdf4" opacity=".55"/></g>`;
  const L = {
    2: [[30, 22, G, 26], [30, 58, B, 26]],
    3: [[30, 21, R, 26], [17, 58, G, 26], [43, 58, G, 26]],
    4: [[17, 22, G, 26], [43, 22, B, 26], [17, 58, B, 26], [43, 58, G, 26]],
    5: [[14, 21, G, 25], [46, 21, B, 25], [30, 40, R, 25], [14, 59, B, 25], [46, 59, G, 25]],
    6: [14, 30, 46].flatMap(x => [[x, 22, G, 26], [x, 58, B, 26]]),
    7: [[30, 14, R, 19], ...[14, 30, 46].flatMap(x => [[x, 39, x === 30 ? B : G, 20], [x, 64, x === 30 ? B : G, 20]])],
    8: [[11, 22, G, 26], [49, 22, G, 26], [23, 24, G, 24, 28], [37, 24, G, 24, -28], [11, 58, B, 26], [49, 58, B, 26], [23, 56, B, 24, -28], [37, 56, B, 24, 28]],
    9: [[14, G], [30, R], [46, B]].flatMap(([x, c]) => [15, 40, 65].map(y => [x, y, c, 20])),
  };
  const bird = `<path d="M33 24c10 2 15 12 13 24-1 9-8 16-17 16-8 0-13-6-13-13 0-8 6-11 8-17 1-4 3-9 9-10z" fill="${G}"/><path d="M42 48c6 6 8 14 7 24-6-6-12-9-19-9 6-3 10-8 12-15z" fill="${B}"/><path d="M19 52c-7 3-10 9-10 17 6-5 11-7 18-7-4-2-7-5-8-10z" fill="${R}"/><circle cx="28" cy="17" r="9" fill="${R}"/><path d="M20 15 9 19l11 4z" fill="#d99a1c"/><circle cx="26" cy="15" r="2" fill="#fffdf4"/><path d="M29 8c1-4 4-6 7-6-1 4-2 6-4 8z" fill="${G}"/><path d="M27 38c6 0 11 4 12 12-7 1-12-3-12-12z" fill="#fffdf4" opacity=".8"/><path d="M27 64v9m7-9v9" stroke="#d99a1c" stroke-width="2.5"/>`;
  const petals = [0, 45, 90, 135, 180, 225, 270, 315].map(a => `<ellipse cx="30" cy="27" rx="4" ry="7.5" fill="${a % 90 ? G : R}" transform="rotate(${a} 30 40)"/>`).join('');
  function face(t) {
    if (t === 27) return `<text x="30" y="58" font-size="52" fill="${R}" text-anchor="middle" class="kai">中</text>`;
    const n = t % 9 + 1, s = (t / 9) | 0;
    if (s === 0) return `<text x="30" y="36" font-size="34" fill="${K}" text-anchor="middle" class="kai">${NUM[n - 1]}</text><text x="30" y="72" font-size="34" fill="${R}" text-anchor="middle" class="kai">萬</text>`;
    if (s === 1) return n === 1 ? bird : L[n].map(a => stick(...a)).join('');
    if (n === 1) return `<circle cx="30" cy="40" r="25" fill="${B}"/><circle cx="30" cy="40" r="21.5" fill="#fffdf4"/>${petals}<circle cx="30" cy="40" r="6" fill="${R}"/>`;
    return P[n].map(a => dot(...a)).join('');
  }
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('style', 'position:absolute;width:0;height:0'); svg.setAttribute('aria-hidden', 'true');
  svg.innerHTML = Array.from({ length: 28 }, (_, t) => `<symbol id="t${t}" viewBox="0 0 60 80">${face(t)}</symbol>`).join('');
  document.body.prepend(svg);
  window.tileName = t => t === 27 ? '红中' : NUM[t % 9] + '万条筒'[(t / 9) | 0];
  // 一张牌的 HTML；t 为 null 画牌背
  window.tileHTML = (t, cls = '', attr = '') => t == null
    ? `<i class="tile back ${cls}"></i>`
    : `<i class="tile ${cls}" ${attr} role="img" aria-label="${tileName(t)}"><svg viewBox="0 0 60 80" aria-hidden="true"><use href="#t${t}"/></svg></i>`;
})();
