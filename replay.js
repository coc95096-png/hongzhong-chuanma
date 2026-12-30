// 复盘和复算：同一个种子 + 同样的每一步选择，裁判必然得出同样的一局
(function (root) {
  const E = typeof module !== 'undefined' && module.exports ? require('./engine.js') : root.MJ;
  const NUM = '一二三四五六七八九', nm = t => (t === 27 ? '红中' : NUM[t % 9] + '万条筒'[(t / 9) | 0]);
  const hex = b => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');
  const cr = root.crypto || globalThis.crypto;
  const salt = () => { try { return hex(cr.getRandomValues(new Uint8Array(16))); } catch { return ''; } };
  // 指纹 = SHA-256("种子:盐")，发牌前算好
  const hash = async h => { try { return h.salt ? hex(await cr.subtle.digest('SHA-256', new TextEncoder().encode(`${h.seed}:${h.salt}`))) : ''; } catch { return ''; } };

  async function run(rec, who) {
    const steps = []; let wall = null, asked = 0;
    const out = (ok, say) => ({ ok, say, steps, wall });
    if (rec.v !== E.VERSION) return out(false, '这局是旧版裁判打的，规则后来修过，不能用新版复算。');
    const h = new E.Hand({
      rule: rec.rule, seed: rec.seed, dealer: rec.dealer, haidi: rec.haidi, names: who, replay: rec.answers,
      agents: Array(4).fill({ ask: async (k, v, o) => { asked++; return E.Basic[k](v, o); } }),
      onEvent: (type, d) => {
        const n = d.seat != null ? who[d.seat] : '';
        if (type === 'fault' || type === 'exchangeStart' || type === 'bugangTry') return;
        const T = {
          deal: () => `发牌，${who[h.dealer]}坐庄`,
          exchanged: () => '换三张：' + h.players.map(p => `${who[p.seat]}拿到${p.got.map(nm).join('、')}`).join('；'),
          missing: () => '定缺：' + h.players.map(p => who[p.seat] + '缺' + { w: '万', t: '条', b: '筒' }[p.missing]).join('，'),
          draw: () => `${n}摸到${nm(h.drawn)}`,
          discard: () => `${n}打出${nm(d.tile)}`,
          peng: () => `${n}碰${nm(d.tile)}`,
          gang: () => `${n}${{ angang: '暗杠', bugang: '巴杠', minggang: '点杠' }[d.kind]}${nm(d.tile)}`,
          hu: () => d.seats.map(s => who[s]).join('、') + (d.self ? '自摸' : '胡') + nm(d.tile) + (d.self ? '' : `，${who[d.from]}${d.extra === '抢杠' ? '被抢杠' : '点炮'}`),
          end: () => d.reason,
        };
        steps.push({
          text: T[type](), seat: d.seat != null ? d.seat : d.seats ? d.seats[0] : -1, drew: type === 'draw' ? h.drawn : null,
          players: h.players.map(p => ({ hand: p.hand.slice(), melds: p.melds.map(m => ({ ...m })), discards: p.discards.slice(), missing: p.missing, delta: p.delta, huTile: p.hu ? p.hu.tile : null })),
        });
      },
    });
    wall = E.shuffled(rec.rule, rec.seed);
    const r = await h.play();
    if (asked) return out(false, `记录不完整，缺了 ${asked} 步。`);
    if (r.deltas.join() !== rec.deltas.join()) return out(false, `对不上：记录是 ${rec.deltas.join(' / ')}，复算是 ${r.deltas.join(' / ')}。`);
    if (!rec.hash) return out(true, '复算结果一致：每一步合规，得分一分不差。这局没有指纹。');
    const now = await hash(rec);
    if (!now) return out(true, '复算结果一致。这个环境算不了指纹。');
    if (now !== rec.hash) return out(false, '指纹对不上：种子可能被换过。');
    return out(true, '复算结果一致：指纹对得上，牌没换过，得分一分不差。');
  }
  const api = { salt, hash, run };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.Replay = api;
})(typeof self !== 'undefined' ? self : globalThis);
