// As letras do palco em contornos: o que se vê parado, sem fontes nem imagens, para abrir em qualquer programa de desenho.
// O browser não dá os contornos de uma fonte variável. O HarfBuzz lê o mesmo ficheiro de fonte e calcula-os com os mesmos eixos.
// Tudo isto (0,9 MB, além das fontes) só se descarrega quando se exporta em vetores.
const ALGARISMOS = ['lnum', 'pnum']; // os mesmos algarismos do palco (css/palco.css)
let LIGADO = null; const ABERTAS = new Map(); // chave → promessa da fonte aberta
/** Abre as fontes `chaves` (as da cena) e a da interface. Devolve {letra, texto}. Se falhar (sem rede, por exemplo), a tentativa seguinte começa de novo. */
export async function abrirContornos(urls, chaves = ['dito', 'serif']) {
  const abrir = await (LIGADO ??= ligar().catch(e => { LIGADO = null; throw e; }));
  const uma = k => { if (!ABERTAS.has(k)) ABERTAS.set(k, abrir(urls[k]).catch(e => { ABERTAS.delete(k); throw e; })); return ABERTAS.get(k); };
  const [interfaceF, ...fs] = await Promise.all(['interface', ...chaves].map(uma)), F = Object.fromEntries(chaves.map((k, i) => [k, fs[i]]));
  return {
    /** Os contornos de uma letra lida por `lerLetras`. */
    letra: o => F[o.fonte](o.txt, o.eixos, ALGARISMOS).gs.flatMap(g => mover(g.d, [o.m[0], o.m[1], o.m[2], o.m[3], o.m[4] + o.m[0] * g.x, o.m[5] + o.m[1] * g.x])),
    /** Uma linha de texto da interface (o título e as notas do cartaz). Corta com reticências o que passar de `max`. */
    texto(txt, x, y, tam, peso, al = 'left', max = Infinity) {
      const e = `"wght" ${peso}`; let s = txt; while (s.length > 1 && interfaceF(s, e).avanco * tam > max) s = s.slice(0, -2).trimEnd() + '…';
      const l = interfaceF(s, e), x0 = x - (al === 'right' ? l.avanco : al === 'center' ? l.avanco / 2 : 0) * tam;
      return l.gs.flatMap(g => mover(g.d, [tam, 0, 0, tam, x0 + g.x * tam, y]));
    },
  };
}

const ESC = 16; // o HarfBuzz arredonda às unidades da fonte: pede-se 16 vezes maior
async function ligar() {
  const [hb, { default: abrirWoff2 }] = await Promise.all([import('../../vendor/harfbuzz/index.mjs'), import('../../vendor/woff2/decompress.js')]);
  return async url => {
    const r = await fetch(url); if (!r.ok) throw new Error(`não consegui ler a fonte ${url}`);
    const f = new hb.Font(new hb.Face(new hb.Blob(await abrirWoff2(await r.arrayBuffer())), 0)), upem = f.face.upem; f.setScale(upem * ESC, upem * ESC);
    const vistos = new Map(); let eixosAtuais = null;
    /** Uma linha de texto numa posição dos eixos → [{x, d}], x e avanço em altura de letra (em). */
    return (txt, eixos, marcas = []) => {
      const k = eixos + '|' + txt; if (vistos.has(k)) return vistos.get(k);
      if (eixos !== eixosAtuais) { f.setVariations(lerEixos(eixos).map(([t, v]) => new hb.Variation(t, v))); eixosAtuais = eixos; }
      const b = new hb.Buffer(); b.addText(txt); b.guessSegmentProperties(); hb.shape(f, b, marcas.map(t => new hb.Feature(t, 1)));
      const pos = b.getGlyphPositions(), un = upem * ESC, gs = []; let x = 0;
      b.getGlyphInfos().forEach((g, i) => { gs.push({ x: (x + pos[i].xOffset) / un, d: lerCaminho(f.glyphToPath(g.codepoint), 1 / un) }); x += pos[i].xAdvance; });
      const r2 = { gs, avanco: x / un }; vistos.set(k, r2); return r2;
    };
  };
}
export const lerEixos = s => [...s.matchAll(/"(\w{4})"\s+(-?[\d.]+)/g)].map(m => [m[1], +m[2]]);
/** "M0,0Q…" com y para cima → [[letra, números…]…] com y para baixo, multiplicado por k. */
export const lerCaminho = (s, k = 1) => [...s.matchAll(/([MLQCZ])([^MLQCZ]*)/g)].map(m => [m[1], ...(m[2].match(/-?[\d.]+(?:e-?\d+)?/g) || []).map((v, i) => +v * (i % 2 ? -k : k))]);
/** Aplica a matriz [a b c d e f] a um caminho. */
export const mover = (d, [a, b, c, e, x, y]) => d.map(([l, ...n]) => { const r = [l]; for (let i = 0; i < n.length; i += 2) r.push(a * n[i] + c * n[i + 1] + x, b * n[i] + e * n[i + 1] + y); return r; });

/** Lê as letras que estão paradas no palco: que letra, com que eixos, cor e matriz (de 1 em, na linha de base, para px do palco). */
export function lerLetras(palco) {
  const ls = palco.letters.filter(o => o.el.textContent.trim() && +o.el.style.opacity !== 0), antes = ls.map(o => [o.el.style.transform, o.el.style.rotate]), bloco = palco.block, tb = bloco.style.transform;
  // sem transformações, a caixa que o browser dá é a da letra direita; depois aplicam-se por contas
  ls.forEach(o => { o.el.style.transform = 'none'; o.el.style.rotate = 'none'; }); bloco.style.transform = 'none';
  const r0 = palco.el.getBoundingClientRect(), caixas = ls.map(o => o.el.getBoundingClientRect());
  ls.forEach((o, i) => { [o.el.style.transform, o.el.style.rotate] = antes[i]; }); bloco.style.transform = tb;
  const B = new DOMMatrix(tb || 'none');
  return ls.map((o, i) => {
    const c = caixas[i], base = parseFloat(o.el.style.transformOrigin.split(' ')[1]) / 100, fs = c.height;
    const m = B.translate(c.left - r0.left + c.width / 2, c.top - r0.top + fs * base).rotate(parseFloat(antes[i][1]) || 0).multiply(new DOMMatrix(antes[i][0] || 'none')).translate(-c.width / 2, 0).scale(fs, fs);
    return { txt: o.el.textContent, fonte: o.ax.fonte, eixos: o.el.style.fontVariationSettings, cor: emHex(getComputedStyle(o.el).color), palavra: o.w, m: [m.a, m.b, m.c, m.d, m.e, m.f] };
  });
}
const emHex = c => '#' + c.match(/[\d.]+/g).slice(0, 3).map(v => Math.round(+v).toString(16).padStart(2, '0')).join('');

// ---------- escrever ----------
const n2 = v => String(+v.toFixed(2)), xml = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
export const emSvg = d => d.map(([l, ...n]) => l + n.map(n2).join(' ')).join('');
/** desenho: {w, h, titulo, fundo?, grupos: [{nome, formas: [{cor, d}]}]}, em px. `medida`: a unidade da largura e da altura no ficheiro. */
export function svg({ w, h, titulo, fundo, grupos }, medida = [w, h]) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${medida[0]}" height="${medida[1]}" viewBox="0 0 ${n2(w)} ${n2(h)}">\n<title>${xml(titulo)}</title>\n${fundo ? `<rect id="fundo" width="${n2(w)}" height="${n2(h)}" fill="${fundo}"/>\n` : ''}${grupos.map(g => `<g id="${xml(g.nome)}">${g.formas.map(f => `<path fill="${f.cor}" d="${emSvg(f.d)}"/>`).join('')}</g>`).join('\n')}\n</svg>\n`;
}
const cubica = (p, [x1, y1, x, y]) => [p[0] + 2 / 3 * (x1 - p[0]), p[1] + 2 / 3 * (y1 - p[1]), x + 2 / 3 * (x1 - x), y + 2 / 3 * (y1 - y), x, y]; // o PDF só tem curvas cúbicas
/** O mesmo desenho como página de PDF (instruções, sem compressão). k: pontos por px. */
export function emPdf({ w, h, fundo, grupos }, k) {
  const rgb = c => [1, 3, 5].map(i => +(parseInt(c.slice(i, i + 2), 16) / 255).toFixed(4)).join(' ') + ' rg', s = [`${+k.toFixed(6)} 0 0 ${-k.toFixed(6)} 0 ${n2(h * k)} cm`]; let cor = null;
  if (fundo) s.push(rgb(fundo), `0 0 ${n2(w)} ${n2(h)} re f`);
  for (const g of grupos) for (const f of g.formas) {
    if (f.cor !== cor) s.push(rgb(cor = f.cor)); let p = [0, 0];
    for (const [l, ...n] of f.d) { if (l === 'Z') { s.push('h'); continue; } s.push((l === 'Q' ? cubica(p, n) : n).map(n2).join(' ') + { M: ' m', L: ' l', Q: ' c', C: ' c' }[l]); p = n.slice(-2); }
    if (f.d.length) s.push('f');
  }
  return s.join('\n');
}
