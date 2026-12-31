// O cartaz da cena: todas as falas numa folha A3, lidas de cima para baixo pela ordem em que foram ditas.
// Todas têm a mesma escala, por isso um grito continua maior do que um sussurro; quanto maior o silêncio, maior o espaço.
import { criarMotor } from '../motor/motor.js';
import { resolver } from '../ajustes.js';
import { cssDasFontes, fontesDaCena } from '../fontes.js';
import { abrirContornos, emPdf, lerLetras, mover, svg } from './contornos.js';

export const A3 = { W: 3508, H: 4961 }; // 297 × 420 mm a 300 pontos por polegada
const FUNDOS = { papel: { fundo: '#f4f3ee', texto: '#1b1b1b', nota: '#5e5c54', tinta: 'papel' }, escuro: { fundo: '#0c0b0a', texto: '#ecebe4', nota: '#a9a79d', tinta: 'clara' }, transparente: { fundo: null, texto: '#1b1b1b', nota: '#5e5c54', tinta: 'papel' } };
const seg = t => { const s = Math.floor(t); return s >= 60 ? `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` : t.toFixed(1).replace('.', ',') + ' s'; };

const PAUSA = 16; // o espaço entre duas falas coladas, em px do palco; cada segundo de silêncio soma 26, até 3 s
/** Arruma as frases em colunas, com a maior escala que caiba. `itens`: [{w, h, pausa, segue}] em px do palco (segue: continua a fala anterior, sem rótulo novo). Devolve {k, colunas:[[índice…]…], larg}. */
export function arrumar(itens, L, A, { entre = L * 0.05, rotulo = 0, maxCol = 6 } = {}) {
  const larg = Math.max(...itens.map(i => i.w)); let melhor = null;
  // um silêncio que calha na mudança de coluna fica como espaço no alto da coluna seguinte
  const encher = (k, alt) => { const cs = [[]]; let y = 0; itens.forEach((it, i) => { const e = i ? it.pausa * k : 0, h = it.h * k; if (cs.at(-1).length && y + e + (it.segue ? 0 : rotulo) + h > alt) { cs.push([i]); y = e + rotulo + h; } else { cs.at(-1).push(i); y += e + (it.segue ? 0 : rotulo) + h; } }); return cs; };
  const alta = it => it.h + it.pausa;
  for (let n = 1; n <= Math.min(maxCol, itens.length); n++) {
    const col = (L - (n - 1) * entre) / n; let lo = 0, hi = Math.min(col / larg, ...itens.map(i => (A - rotulo) / alta(i))); if (!(hi > 0)) continue;
    if (encher(hi, A).length > n) { for (let q = 0; q < 24; q++) { const m = (lo + hi) / 2; if (encher(m, A).length <= n) lo = m; else hi = m; } } else lo = hi;
    if (!lo) continue;
    if (!melhor || lo > melhor.k * 1.02) { // a mesma escala com as colunas mais iguais: baixa-se a altura até deixar de caber
      let a = 0, b = A; for (let q = 0; q < 20; q++) { const m = (a + b) / 2, cs = itens.some(i => rotulo + alta(i) * lo > m) ? null : encher(lo, m); if (cs && cs.length <= n) b = m; else a = m; }
      const colunas = encher(lo, b); melhor = { k: lo, colunas, larg: (L - (colunas.length - 1) * entre) / colunas.length };
    }
  }
  return melhor;
}
/** Onde fica cada fala: {coluna, rotulo (se leva), y}. O espaço estica-se por igual na folha toda, para o mesmo silêncio medir o mesmo em qualquer coluna. */
export function colocar(ar, itens, A, rotulo) {
  const leva = (j, i) => !j || !itens[i].segue, pausaDe = i => i ? itens[i].pausa : 0;
  const folga = Math.min(...ar.colunas.map(ixs => { const p = ixs.reduce((a, i) => a + pausaDe(i), 0), h = ixs.reduce((a, i, j) => a + (leva(j, i) ? rotulo : 0) + itens[i].h * ar.k, 0); return p ? Math.max(ar.k, (A - h) / p) : Infinity; }));
  const passo = isFinite(folga) ? folga : ar.k, r = [];
  ar.colunas.forEach((ixs, coluna) => { let y = 0; ixs.forEach((i, j) => { y += pausaDe(i) * passo; const com = leva(j, i); r[i] = { coluna, rotulo: com ? y : null, y: y + (com ? rotulo : 0) }; y = r[i].y + itens[i].h * ar.k; }); });
  return r;
}

/** Compõe o cartaz sem o desenhar: onde fica cada texto e cada fala. A imagem e os vetores partem daqui. */
function compor(d, { fundo = 'papel', titulo = '', largura = A3.W }) {
  const F = FUNDOS[fundo], W = largura, H = Math.round(W * A3.H / A3.W), u = W / 100, textos = [];
  const el = document.createElement('div'); el.setAttribute('aria-hidden', 'true'); el.style.cssText = `position:fixed;left:-9999px;top:0;width:${SW}px;height:${SH}px;visibility:hidden`; document.body.append(el);
  try {
    const cor = { ...(d.ajustes && d.ajustes.cor || { modo: 'voz' }), tinta: F.tinta };
    if (cor.modo === 'unica' && fundo !== 'escuro') cor.unica = escuraQueChegue(cor.unica) ? cor.unica : F.texto; // uma cor clara não se lia no papel
    const m = criarMotor(el); m.medirBase(); m.definirMovimentoReduzido(false); m.definirCor(cor); m.definirAjustes(f => resolver(d.ajustes, f)); m.carregar(d);
    const ser = new XMLSerializer(), itens = []; let fim = 0;
    m.frases.forEach((p, i) => { const b = m.parada(i); if (!(b.x1 > b.x0)) return; const antes = itens.at(-1), segue = !!antes && b.id != null && antes.id === b.id, pausa = segue ? PAUSA / 2 : PAUSA + 26 * Math.min(3, Math.max(0, antes ? b.inicio - fim : 0)); fim = Math.max(fim, b.fim); itens.push({ ...b, w: b.x1 - b.x0, h: b.y1 - b.y0, pausa, segue, html: ser.serializeToString(m.palco.wrap), letras: lerLetras(m.palco) }); });
    if (!itens.length) throw new Error('a cena não tem frases');
    const M = u * 6, topo = M + u * 5.5, base = H - M - u * 4.5, rot = u * 1.9, ar = arrumar(itens, W - 2 * M, base - topo, { rotulo: rot, entre: u * 5 });
    const letra = (...t) => textos.push(t), dur = Math.max(+((d.origem || {}).duracao) || 0, fim);
    letra(titulo, M, M + u * 1.6, u * 1.9, 700, F.texto, 'left', W - 2 * M - u * 14); letra(seg(dur), W - M, M + u * 1.6, u * 1.9, 400, F.nota, 'right');
    letra('Mais força, mais peso e tamanho. Mais depressa, mais estreita. A emoção dá a forma e a cor diz quem fala.', M, H - M, u * 1.15, 400, F.nota); letra('Visualizador de Diálogo', W - M, H - M, u * 1.15, 700, F.nota, 'right');
    const riscos = [M + u * 3, H - M - u * 2.4].map(y => [M, y, W - 2 * M, Math.max(1, u * 0.06)]), onde = colocar(ar, itens, base - topo, rot);
    const falas = itens.map((it, i) => {
      const o = onde[i], x0 = M + o.coluna * (ar.larg + u * 5), w = it.w * ar.k, h = it.h * ar.k, y = topo + o.y;
      const x = it.coluna === 'l' ? x0 : it.coluna === 'r' ? x0 + ar.larg - w : x0 + (ar.larg - w) / 2;
      if (o.rotulo != null) letra(`${it.voz}  ${seg(it.inicio)}`, it.coluna === 'l' ? x : it.coluna === 'r' ? x + w : x + w / 2, topo + o.rotulo + u, u * 1.05, 400, F.nota, it.coluna === 'l' ? 'left' : it.coluna === 'r' ? 'right' : 'center');
      return { it, x, y, w, h };
    });
    return { W, H, F, k: ar.k, textos, riscos, falas };
  } finally { el.remove(); }
}
const SW = 432, SH = 540, RISCO = 0.45; // o palco escondido, e a força dos dois riscos

/** Desenha o cartaz. op: {fontes, fundo, titulo, largura?, cancelado?, aoProgresso?}. Devolve o canvas, ou null se foi cancelado. */
export async function desenharCartaz(d, op) {
  const { fontes, cancelado = () => false, aoProgresso = () => {} } = op, { W, H, F, k, textos, riscos, falas } = compor(d, op);
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H; const ctx = cv.getContext('2d');
  if (F.fundo) { ctx.fillStyle = F.fundo; ctx.fillRect(0, 0, W, H); }
  for (const [txt, x, y, tam, peso, corT, al = 'left', max] of textos) { ctx.font = `${peso} ${tam}px "Atkinson Hyperlegible Next",system-ui,sans-serif`; ctx.fillStyle = corT; ctx.textAlign = al; ctx.textBaseline = 'alphabetic'; let s = txt; if (max) while (s.length > 1 && ctx.measureText(s).width > max) s = s.slice(0, -2).trimEnd() + '…'; ctx.fillText(s, x, y); }
  ctx.fillStyle = F.nota; ctx.globalAlpha = RISCO; for (const r of riscos) ctx.fillRect(...r); ctx.globalAlpha = 1;
  let feitos = 0; cv.falas = [];
  for (const { it, x, y, w, h } of falas) {
    if (cancelado()) return null;
    cv.falas.push({ id: it.id, inicio: it.inicio, x, y, w, h });
    const g = 14, pw = Math.ceil((it.w + 2 * g) * k), ph = Math.ceil((it.h + 2 * g) * k), css = cssDasFontes(fontes, it.html) + CSS_PALCO;
    // a escala vai em CSS e não no viewBox, que o Safari ignora dentro do foreignObject
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${pw}" height="${ph}"><style>${css.replace(/&/g, '&amp;').replace(/</g, '&lt;')}</style><foreignObject width="${pw}" height="${ph}"><div xmlns="http://www.w3.org/1999/xhtml" style="position:relative;width:${SW}px;height:${SH}px;transform-origin:0 0;transform:scale(${k}) translate(${g - it.x0}px,${g - it.y0}px)">${it.html}</div></foreignObject></svg>`;
    const img = new Image(); img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg); await img.decode(); ctx.drawImage(img, x - g * k, y - g * k);
    aoProgresso(++feitos, falas.length); await new Promise(r => setTimeout(r, 0));
  }
  return cv;
}
/** O mesmo cartaz em contornos. op: {urls, fundo, titulo, cancelado?, aoProgresso?}. Devolve o desenho para `svg` ou `emPdf`. */
export async function cartazEmContornos(d, op) {
  const { urls, titulo = '', cancelado = () => false, aoProgresso = () => {} } = op, ct = await abrirContornos(urls, fontesDaCena(d)), { W, H, F, k, textos, riscos, falas } = compor(d, op), grupos = [];
  const risco = mistura(F.nota, F.fundo || '#ffffff', RISCO); // cor cheia: nem todos os programas leem transparências
  grupos.push({ nome: 'riscos', formas: riscos.map(([x, y, w, h]) => ({ cor: risco, d: [['M', x, y], ['L', x + w, y], ['L', x + w, y + h], ['L', x, y + h], ['Z']] })) });
  grupos.push({ nome: 'textos', formas: textos.filter(t => t[0]).map(([txt, x, y, tam, peso, cor, al, max]) => ({ cor, d: ct.texto(txt, x, y, tam, peso, al, max) })) });
  for (const [i, { it, x, y }] of falas.entries()) {
    if (cancelado()) return null;
    grupos.push({ nome: `fala-${i + 1}-${it.voz}`, formas: it.letras.map(o => ({ cor: o.cor, d: mover(ct.letra(o), [k, 0, 0, k, x - it.x0 * k, y - it.y0 * k]) })) });
    aoProgresso(i + 1, falas.length); await new Promise(r => setTimeout(r, 0));
  }
  return { w: W, h: H, titulo: titulo || 'Cartaz da cena', fundo: F.fundo, grupos };
}
const mistura = (a, b, q) => '#' + [1, 3, 5].map(i => Math.round(parseInt(a.slice(i, i + 2), 16) * q + parseInt(b.slice(i, i + 2), 16) * (1 - q)).toString(16).padStart(2, '0')).join('');
const CSS_PALCO = '.block,.goo{position:absolute;inset:0}.line{position:absolute;display:flex;align-items:flex-end;white-space:nowrap;font-family:"Dito",sans-serif}.l{display:inline-block;font-variant-numeric:lining-nums proportional-nums;line-height:1;height:1em}.gap{display:inline-block;width:.22em;height:1px}*{visibility:visible}';
function escuraQueChegue(h) { const l = [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255).map(c => c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4); return 0.89 / (0.2126 * l[0] + 0.7152 * l[1] + 0.0722 * l[2] + 0.05) >= 3; }

const PW = 841.89, PH = 1190.55; // A3 em pontos
const comprimir = async txt => new Uint8Array(await new Response(new Blob([txt]).stream().pipeThrough(new CompressionStream('deflate'))).arrayBuffer());
/** Um PDF de uma página A3 com o cartaz em contornos. */
export async function pdfDeContornos(desenho) {
  const enc = new TextEncoder(), partes = [], onde = [], c = await comprimir(emPdf(desenho, PW / desenho.w)); let n = 0;
  const por = x => { const b = typeof x === 'string' ? enc.encode(x) : x; partes.push(b); n += b.length; }, obj = (i, ...cs) => { onde[i] = n; por(`${i} 0 obj\n`); cs.forEach(por); por('\nendobj\n'); };
  por('%PDF-1.4\n'); por(Uint8Array.of(37, 226, 227, 207, 211, 10));
  obj(1, '<</Type/Catalog/Pages 2 0 R>>'); obj(2, '<</Type/Pages/Kids[3 0 R]/Count 1>>');
  obj(3, `<</Type/Page/Parent 2 0 R/MediaBox[0 0 ${PW} ${PH}]/Resources<<>>/Contents 4 0 R>>`);
  obj(4, `<</Filter/FlateDecode/Length ${c.length}>>\nstream\n`, c, '\nendstream');
  const x = n; por(`xref\n0 5\n0000000000 65535 f \n${[1, 2, 3, 4].map(i => String(onde[i]).padStart(10, '0') + ' 00000 n \n').join('')}trailer\n<</Size 5/Root 1 0 R>>\nstartxref\n${x}\n%%EOF`);
  return new Blob(partes, { type: 'application/pdf' });
}
const emBlob = (cv, tipo, q) => new Promise((res, rej) => { try { cv.toBlob(b => b ? res(b) : rej(new Error('imagem vazia')), tipo, q); } catch (e) { rej(e); } });
export async function exportarCartaz(d, op) {
  if (op.tipo === 'png') { const cv = await desenharCartaz(d, op); return cv && { ficheiro: await emBlob(cv, 'image/png'), n: 1 }; }
  const c = await cartazEmContornos(d, op); if (!c) return null;
  return { ficheiro: op.tipo === 'pdf' ? await pdfDeContornos(c) : new Blob([svg(c, ['297mm', '420mm'])], { type: 'image/svg+xml' }), n: 1 };
}
