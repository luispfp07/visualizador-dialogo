// Exportação transparente (da demo v40): cada fotograma é o render(t) do motor no tempo exato,
// copiado do palco para uma imagem SVG (com as fontes Dito embutidas) e passado a PNG com fundo transparente.
// Vários fotogramas vão juntos numa só imagem SVG, para as fontes só serem lidas uma vez por lote.
import { crc32, zipBlob } from './zip.js';

const CSS_PALCO = '.block,.goo{position:absolute;inset:0}.line{position:absolute;display:flex;align-items:flex-end;white-space:nowrap;font-family:"Dito",sans-serif}.l{display:inline-block;line-height:1;height:1em}.gap{display:inline-block;width:.22em;height:1px}';
const esc = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

let FONTES = null;
async function dataUrl(url) {
  const b = new Uint8Array(await (await fetch(url)).arrayBuffer());
  let s = ''; for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode.apply(null, b.subarray(i, i + 0x8000));
  return 'data:font/woff2;base64,' + btoa(s);
}
export async function fontesEmbutidas(urls) {
  if (FONTES) return FONTES;
  const [d, s] = await Promise.all([dataUrl(urls.dito), dataUrl(urls.serif)]);
  return FONTES = {
    dito: `@font-face{font-family:"Dito";src:url(${d}) format("woff2")}`,
    serif: `@font-face{font-family:"Dito Serif";src:url(${s}) format("woff2")}`,
  };
}

export function tamanhoSaida(SW, SH, escolha, videoWH) {
  const ar = SW / SH; let OW, OH;
  if (escolha === 'video' && videoWH && Math.abs(videoWH[0] / videoWH[1] - ar) < 0.01) [OW, OH] = videoWH;
  else { const S = escolha === 'video' ? 1080 : +escolha; if (ar >= 1) { OH = S; OW = S * ar; } else { OW = S; OH = S / ar; } }
  const par = x => Math.max(2, Math.round(x / 2) * 2);
  return [par(OW), par(OH)];
}

// Devolve {zip, n}. Lança SecurityError no Safari (o canvas fica "manchado" pelo foreignObject).
export async function exportarSequencia(motor, { t0, t1, fps, OW, OH, base, leiaMe, fontes, aoProgresso = () => {}, cancelado = () => false }) {
  const st = motor.palco, SW = st.el.clientWidth, SH = st.el.clientHeight;
  const nF = Math.round((t1 - t0) * fps);
  if (nF < 1) throw new Error('intervalo vazio');
  const N = Math.max(1, Math.min(16, Math.floor(24e6 / (OW * OH))));
  const cv = document.createElement('canvas'); cv.width = OW; cv.height = OH; const ctx = cv.getContext('2d');
  const ser = new XMLSerializer(), ficheiros = [], T0 = performance.now();
  motor.reiniciar(); if (t0 > 0.05) motor.render(Math.max(0, t0 - 1 / fps)); // a frase que já estava no ecrã entra sem transição
  for (let f0 = 0; f0 < nF; f0 += N) {
    if (cancelado()) return null;
    const n = Math.min(N, nF - f0); let partes = '';
    for (let j = 0; j < n; j++) {
      motor.render(t0 + (f0 + j) / fps);
      partes += `<foreignObject x="0" y="${j * SH}" width="${SW}" height="${SH}"><div xmlns="http://www.w3.org/1999/xhtml" style="position:relative;width:${SW}px;height:${SH}px;overflow:hidden">${ser.serializeToString(st.wrap)}</div></foreignObject>`;
    }
    const css = fontes.dito + (partes.includes('Dito Serif') ? fontes.serif : '') + CSS_PALCO;
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${OW}" height="${OH * n}" viewBox="0 0 ${SW} ${SH * n}"><style>${esc(css)}</style>${partes}</svg>`;
    const img = new Image(); img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg); await img.decode();
    for (let j = 0; j < n; j++) {
      ctx.clearRect(0, 0, OW, OH); ctx.drawImage(img, 0, j * OH, OW, OH, 0, 0, OW, OH);
      const b = await new Promise((res, rej) => { try { cv.toBlob(x => x ? res(x) : rej(new Error('imagem vazia')), 'image/png'); } catch (e) { rej(e); } });
      const u = new Uint8Array(await b.arrayBuffer());
      ficheiros.push({ nome: `${base}_${fps}fps/${base}_${String(f0 + j).padStart(5, '0')}.png`, bytes: u, crc: crc32(u) });
    }
    const feitos = f0 + n, s = (performance.now() - T0) / 1000;
    aoProgresso(feitos, nF, s / feitos * (nF - feitos));
    await new Promise(r => setTimeout(r, 0));
  }
  const leia = new TextEncoder().encode(leiaMe(nF));
  ficheiros.unshift({ nome: `${base}_${fps}fps/LEIA-ME.txt`, bytes: leia });
  return { zip: zipBlob(ficheiros), n: nF };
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
