// Exportação transparente (da demo v40): cada fotograma é o render(t) do motor no tempo exato,
// copiado do palco para uma imagem SVG (com as fontes Dito embutidas) e passado a PNG com fundo transparente.
// Vários fotogramas vão juntos numa só imagem SVG, para as fontes só serem lidas uma vez por lote.
import { crc32, zipBlob } from './zip.js';
import { fotogramasPorImagem } from '../capacidades.js';
import { FONTES, cssDasFontes } from '../fontes.js';

const CSS_PALCO = '.block,.goo{position:absolute;inset:0}.line{position:absolute;display:flex;align-items:flex-end;white-space:nowrap;font-family:"Dito",sans-serif}.l{display:inline-block;font-variant-numeric:lining-nums proportional-nums;line-height:1;height:1em}.gap{display:inline-block;width:.22em;height:1px}';
const esc = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

const EMBUTIDAS = new Map(); // chave → promessa da regra @font-face com o ficheiro lá dentro
async function dataUrl(url) {
  const r = await fetch(url); if (!r.ok) throw new Error(`não consegui ler a fonte ${url}`);
  const b = new Uint8Array(await r.arrayBuffer());
  let s = ''; for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode.apply(null, b.subarray(i, i + 0x8000));
  return 'data:font/woff2;base64,' + btoa(s);
}
/** As fontes que a cena usa (`chaves`), prontas a ir dentro de uma imagem: {chave: '@font-face…'}. */
export async function fontesEmbutidas(urls, chaves = ['dito', 'serif']) {
  const regra = k => { if (!EMBUTIDAS.has(k)) EMBUTIDAS.set(k, dataUrl(urls[k]).then(u => `@font-face{font-family:${FONTES[k].familia};src:url(${u}) format("woff2")}`).catch(e => { EMBUTIDAS.delete(k); throw e; })); return EMBUTIDAS.get(k); };
  return Object.fromEntries(await Promise.all(chaves.map(async k => [k, await regra(k)])));
}

export function tamanhoSaida(SW, SH, escolha, videoWH) {
  const ar = SW / SH; let OW, OH;
  if (escolha === 'video' && videoWH && Math.abs(videoWH[0] / videoWH[1] - ar) < 0.01) [OW, OH] = videoWH;
  else { const S = escolha === 'video' ? 1080 : +escolha; if (ar >= 1) { OH = S; OW = S * ar; } else { OW = S; OH = S / ar; } }
  const par = x => Math.max(2, Math.round(x / 2) * 2);
  return [par(OW), par(OH)];
}

// Desenha o lettering fotograma a fotograma num canvas transparente (OW×OH) e entrega-o a `usar(canvas, ctx, i)`.
// Lança SecurityError nos Safari antigos (o canvas fica "manchado" pelo foreignObject). Devolve false se foi cancelado.
// O motor mede o palco a cada frase. Enquanto se exporta, o palco fica com o tamanho que tinha no início:
// mudar de passo ou de janela já não altera o tamanho da letra a meio do vídeo.
export async function percorrer(motor, op, usar) {
  const el = motor.palco.el, r = el.getBoundingClientRect(), antes = el.getAttribute('style');
  Object.assign(el.style, { inset: '0 auto auto 0', width: r.width + 'px', height: r.height + 'px' });
  try { return await fotogramas(motor, op, usar); } finally { if (antes == null) el.removeAttribute('style'); else el.setAttribute('style', antes); }
}
async function fotogramas(motor, { t0, t1, fps, OW, OH, fontes, aoProgresso = () => {}, cancelado = () => false }, usar) {
  const st = motor.palco, SW = st.el.clientWidth, SH = st.el.clientHeight, nF = Math.round((t1 - t0) * fps);
  if (nF < 1) throw new Error('intervalo vazio');
  const cabem = await fotogramasPorImagem(), umAum = cabem < 2; // Safari: um fotograma por imagem, com a escala em CSS
  const N = Math.max(1, Math.min(cabem, Math.floor(24e6 / (OW * OH))));
  const cv = document.createElement('canvas'); cv.width = OW; cv.height = OH; const ctx = cv.getContext('2d', { willReadFrequently: true });
  const ser = new XMLSerializer(), T0 = performance.now();
  // o WebKit não aumenta o desfoque da sombra com a escala em CSS: aumenta-se aqui, senão a sombra saía mais fina do que no palco
  const sombras = x => umAum ? x.replace(/drop-shadow\((.*?)([\d.]+)px\)/g, (_, a, d) => `drop-shadow(${a}${(d * OW / SW).toFixed(2)}px)`) : x;
  motor.reiniciar(); if (t0 > 0.05) motor.render(Math.max(0, t0 - 1 / fps)); // a frase que já estava no ecrã entra sem transição
  // Nas pausas e entre palavras a letra fica parada. Um fotograma igual ao anterior não se volta a desenhar:
  // `usar` recebe-o com repetida = true e pode aproveitar o que já codificou.
  let anterior = null, f0 = 0, guardado = null; // guardado: já desenhado, mas não coube no lote (desenhar duas vezes o mesmo instante mudava-o)
  while (f0 < nF) {
    const novas = [], quadros = []; // quadros: true = usa a imagem nova seguinte, false = repete a que está no canvas
    while (f0 + quadros.length < nF && quadros.length < N * 8) {
      if (guardado == null) motor.render(t0 + (f0 + quadros.length) / fps);
      const x = guardado ?? ser.serializeToString(st.wrap); guardado = null;
      if (x === anterior) { quadros.push(false); continue; }
      if (novas.length === N) { guardado = x; break; }
      anterior = x; novas.push(x); quadros.push(true);
    }
    let img = null; const n = novas.length;
    if (n) {
      const partes = novas.map((x, j) => umAum ? `<foreignObject width="${OW}" height="${OH}"><div xmlns="http://www.w3.org/1999/xhtml" style="position:relative;width:${SW}px;height:${SH}px;overflow:hidden;transform-origin:0 0;transform:scale(${OW / SW},${OH / SH})">${sombras(x)}</div></foreignObject>`
        : `<foreignObject x="0" y="${j * SH}" width="${SW}" height="${SH}"><div xmlns="http://www.w3.org/1999/xhtml" style="position:relative;width:${SW}px;height:${SH}px;overflow:hidden">${x}</div></foreignObject>`).join('');
      // preserveAspectRatio="none": sem ele, o arredondamento da altura do palco acumulava-se e o texto descia
      // uma fração de píxel por fotograma dentro do lote, voltando ao sítio de 16 em 16 imagens
      const css = cssDasFontes(fontes, partes) + CSS_PALCO;
      const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${OW}" height="${OH * n}"${umAum ? '' : ` viewBox="0 0 ${SW} ${SH * n}" preserveAspectRatio="none"`}><style>${esc(css)}</style>${partes}</svg>`;
      img = new Image(); img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg); await img.decode();
    }
    let j = 0;
    for (const [q, nova] of quadros.entries()) {
      if (cancelado()) return false;
      if (nova) { ctx.clearRect(0, 0, OW, OH); ctx.drawImage(img, 0, j++ * OH, OW, OH, 0, 0, OW, OH); }
      await usar(cv, ctx, f0 + q, !nova);
      const feitos = f0 + q + 1; aoProgresso(feitos, nF, (performance.now() - T0) / 1000 / feitos * (nF - feitos));
    }
    f0 += quadros.length;
    await new Promise(r => setTimeout(r, 0));
  }
  return true;
}

// Sequência PNG num .zip. Devolve {ficheiro, n}, ou null se foi cancelada.
export async function exportarSequencia(motor, op) {
  const { base, fps, leiaMe } = op, ficheiros = [], nomeDe = i => `${base}_${fps}fps/${base}_${String(i).padStart(5, '0')}.png`;
  let u = null, crc = 0;
  const ok = await percorrer(motor, op, async (cv, _, i, repetida) => {
    if (repetida) { ficheiros.push({ nome: nomeDe(i), bytes: u, crc }); return; }
    const b = await new Promise((res, rej) => { try { cv.toBlob(x => x ? res(x) : rej(new Error('imagem vazia')), 'image/png'); } catch (e) { rej(e); } });
    u = new Uint8Array(await b.arrayBuffer()); crc = crc32(u);
    ficheiros.push({ nome: nomeDe(i), bytes: u, crc });
  });
  if (!ok) return null;
  const n = ficheiros.length;
  ficheiros.unshift({ nome: `${base}_${fps}fps/LEIA-ME.txt`, bytes: new TextEncoder().encode(leiaMe(n)) });
  return { ficheiro: zipBlob(ficheiros), n };
}

// Descarregar: no artefacto do Claude pela capacidade "downloads"; fora dele, a descarga normal do browser.
let DESCARGAS;
async function descargas() {
  if (DESCARGAS !== undefined) return DESCARGAS;
  try { DESCARGAS = (window.claude && window.claude.use) ? await window.claude.use('downloads') : null; } catch { DESCARGAS = null; }
  return DESCARGAS;
}
export async function descarregar(dados, nome, tipo) {
  const d = await descargas();
  if (d) { await d.save({ filename: nome, data: dados }); return; }
  const blob = dados instanceof Blob ? dados : new Blob([dados], { type: tipo });
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = nome; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}
