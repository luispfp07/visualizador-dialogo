// Tinta clara ou escura, escolhida pela imagem que está por trás de cada frase.
// O vídeo é visto à parte, em miniatura e só em luminância; a decisão é uma por frase, para a cor não mudar a meio.
import { procurarFotograma } from './exportar/procurar.js';

export const MINIMO = 3; // contraste mínimo do WCAG para texto grande
const linear = Float32Array.from({ length: 256 }, (_, i) => { const c = i / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
export const luminancia = (r, g, b) => 0.2126 * linear[r] + 0.7152 * linear[g] + 0.0722 * linear[b];
export const lumHex = h => luminancia(...[1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16)));
export const contraste = (a, b) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);

/** Contraste que a tinta garante em 85% dos pontos do fundo: a mediana escondia as letras que caem em cima de uma cara. */
export function garantido(lum, fundo) {
  const c = Float32Array.from(fundo, f => contraste(lum, f)).sort();
  return c.length ? c[Math.floor(c.length * 0.15)] : Infinity;
}
/** `linhas`: o fundo de cada linha de texto. Conta a linha pior, para não se perder uma palavra em cima de cabelo escuro.
 * A clara é a da app e fica sempre que se lê; depois a escura; se nenhuma chega, a clara com sombra, mais forte (até 1) quanto mais claro o fundo. */
export function escolherTinta(linhas, clara, escura) {
  const pior = tinta => Math.min(Infinity, ...linhas.map(f => garantido(tinta, f)));
  const c = pior(clara); if (c >= MINIMO) return { escura: false, sombra: 0 };
  if (pior(escura) >= MINIMO) return { escura: true, sombra: 0 };
  const claros = Math.max(...linhas.map(f => Float32Array.from(f).sort()[Math.floor(f.length * 0.8)] || 0));
  return { escura: false, sombra: Math.min(1, 0.45 + claros) };
}

/** Luminância do vídeo dentro das caixas (frações do palco), com o vídeo cortado ao centro como no palco e no MP4. Uma lista por caixa. */
export function fundoNasCaixas({ w, h, lum }, caixas, ar) {
  const arV = w / h, fx = Math.min(1, ar / arV), fy = Math.min(1, arV / ar), r = caixas.map(() => []);
  const px = (v, f, n) => Math.max(0, Math.min(n, ((1 - f) / 2 + v * f) * n));
  for (const [i, c] of caixas.entries()) {
    const x0 = Math.floor(px(c.x, fx, w)), x1 = Math.ceil(px(c.x + c.w, fx, w)), y0 = Math.floor(px(c.y, fy, h)), y1 = Math.ceil(px(c.y + c.h, fy, h));
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) r[i].push(lum[y * w + x]);
  }
  return r;
}

const PASSO = 0.25, MAX = 5, LADO = 96;
/** Instantes a ver numa frase: até 5, espalhados pelo tempo em que está no ecrã, numa grelha que se aproveita entre correções. */
export function instantes(t0, t1, dur = Infinity) {
  const n = Math.max(2, Math.min(MAX, Math.ceil((t1 - t0) / 0.6) + 1)), r = new Set();
  for (let i = 0; i < n; i++) r.add(Math.round(Math.max(0, Math.min(dur - 0.05, t0 + (t1 - t0) * i / (n - 1))) / PASSO));
  return [...r];
}

/** Vê o vídeo em segundo plano. `aoVer(chave)` é chamado a cada miniatura. */
export function criarOlheiro(aoVer = () => {}) {
  let v = null, url = null, vistas = new Map(), fila = [], aVer = null, serie = 0, falhou = false;
  const cv = document.createElement('canvas');
  function fechar() { serie++; if (v) { v.removeAttribute('src'); v.load(); } if (url) URL.revokeObjectURL(url); v = url = null; vistas = new Map(); fila = []; aVer = null; falhou = false; }
  async function abrir(ficheiro) {
    v = document.createElement('video'); v.muted = true; v.playsInline = true; v.preload = 'auto'; url = URL.createObjectURL(ficheiro); v.src = url;
    const meu = v; await new Promise((res, rej) => { meu.onloadeddata = res; meu.onerror = () => rej(new Error('vídeo ilegível')); });
    if (!meu.videoWidth) throw new Error('sem imagem');
    const k = LADO / Math.max(meu.videoWidth, meu.videoHeight); cv.width = Math.max(1, Math.round(meu.videoWidth * k)); cv.height = Math.max(1, Math.round(meu.videoHeight * k));
  }
  let ficheiro = null;
  async function ver(meu) {
    try {
      if (!v) await abrir(ficheiro);
      const ctx = cv.getContext('2d', { willReadFrequently: true });
      while (meu === serie && fila.length) {
        const k = fila.shift(); if (vistas.has(k)) continue;
        await procurarFotograma(v, Math.min(Math.max(0, v.duration - 0.05), k * PASSO));
        if (meu !== serie) return;
        ctx.drawImage(v, 0, 0, cv.width, cv.height);
        const d = ctx.getImageData(0, 0, cv.width, cv.height).data, lum = new Float32Array(d.length / 4);
        for (let i = 0; i < lum.length; i++) lum[i] = luminancia(d[i * 4], d[i * 4 + 1], d[i * 4 + 2]);
        vistas.set(k, { w: cv.width, h: cv.height, lum }); aoVer(k);
      }
    } catch { if (meu === serie) { falhou = true; fila = []; } } // sem imagem para ver, fica a tinta clara
    if (meu === serie) aVer = null;
  }
  return {
    usar(f) { fechar(); ficheiro = f || null; },
    /** Põe estes instantes à frente e devolve uma promessa de quando a fila acabar. */
    pedir(chaves) {
      if (!ficheiro || falhou) return Promise.resolve();
      fila = [...new Set(chaves)].filter(k => !vistas.has(k));
      if (!fila.length) return aVer || Promise.resolve();
      if (!aVer) { const p = ver(serie); aVer = p; }
      return aVer;
    },
    ver: chaves => { const r = chaves.map(k => vistas.get(k)); return r.length && r.every(Boolean) ? r : null; },
    get porVer() { return fila.length; },
  };
}
