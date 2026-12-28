// Isolar a voz com o Demucs (htdemucs, ONNX de timcsy/demucs-web-onnx), como no caderno.
// O modelo recebe o som em bocados de 7,8 s (44,1 kHz, estéreo) e o espectrograma de cada bocado;
// devolve as 4 fontes (bateria, baixo, outros, voz) em espectro + em tempo. Fica-se com a voz (fonte 3).
import { stft, istft, hann } from './espectro.js';

export const DEMUCS = { sr: 44100, L: 343980, hl: 1024, nfft: 4096, bins: 2048, quadros: 336 };
const { L, hl, nfft, bins, quadros } = DEMUCS;
const win = hann(nfft);

function espectro(canal) { // o spec() do htdemucs
  const le = Math.ceil(L / hl), pad = hl / 2 * 3;
  // F.pad(x, (pad, pad + le*hl - L), mode='reflect') e depois stft centrado
  const n = canal.length, esq = pad, dir = pad + le * hl - L;
  const p = new Float64Array(n + esq + dir);
  for (let i = 0; i < p.length; i++) { let j = i - esq; while (j < 0 || j >= n) { if (j < 0) j = -j; if (j >= n) j = 2 * (n - 1) - j; } p[i] = canal[j]; }
  const z = stft(p, nfft, hl, win);
  return { z, le };
}

function entrada(seg) { // seg: [l, r] Float64Array(L) → x [1, 4, 2048, 336]
  const x = new Float32Array(4 * bins * quadros);
  seg.forEach((canal, c) => {
    const { z } = espectro(canal);
    for (let b = 0; b < bins; b++) for (let q = 0; q < quadros; q++) {
      const k = b * z.nq + q + 2;           // [..., 2:2+le]
      x[((2 * c) * bins + b) * quadros + q] = z.re[k];
      x[((2 * c + 1) * bins + b) * quadros + q] = z.im[k];
    }
  });
  return x;
}

function vozDoEspectro(o0, c) { // o0: [1, 4 fontes, 4, 2048, 336]; fonte 3; canal c → sinal (L)
  const base = 3 * 4 * bins * quadros;
  const nq = quadros + 4, nb = bins + 1;
  const re = new Float64Array(nb * nq), im = new Float64Array(nb * nq);
  for (let b = 0; b < bins; b++) for (let q = 0; q < quadros; q++) {
    re[b * nq + q + 2] = o0[base + ((2 * c) * bins + b) * quadros + q];
    im[b * nq + q + 2] = o0[base + ((2 * c + 1) * bins + b) * quadros + q];
  }
  const pad = hl / 2 * 3, le = hl * Math.ceil(L / hl) + 2 * pad;
  const x = istft({ re, im, nb, nq }, nfft, hl, le, win);
  return x.subarray(pad, pad + L);
}

/** l, r: Float32Array a 44,1 kHz. Devolve {l, r} só com a voz. */
export async function separarVoz(ort, sessao, l, r, aoProgresso = () => {}, cancelado = () => false) {
  const N = l.length;
  // normalizar como o htdemucs: média e desvio da mistura mono
  let m = 0; for (let i = 0; i < N; i++) m += (l[i] + r[i]) / 2; m /= N;
  let v = 0; for (let i = 0; i < N; i++) { const d = (l[i] + r[i]) / 2 - m; v += d * d; } const sd = Math.sqrt(v / N) || 1;
  const outL = new Float32Array(N), outR = new Float32Array(N);
  const nSeg = Math.ceil(N / L);
  for (let s = 0, k = 0; s < N; s += L, k++) {
    if (cancelado()) throw new DOMException('cancelado', 'AbortError');
    const n = Math.min(L, N - s);
    const seg = [new Float64Array(L), new Float64Array(L)];
    for (let i = 0; i < n; i++) { seg[0][i] = (l[s + i] - m) / sd; seg[1][i] = (r[s + i] - m) / sd; }
    const inp = new Float32Array(2 * L); inp.set(seg[0], 0); inp.set(seg[1], L);
    const o = await sessao.run({ input: new ort.Tensor('float32', inp, [1, 2, L]), x: new ort.Tensor('float32', entrada(seg), [1, 4, bins, quadros]) });
    const nomes = sessao.outputNames, o0 = o[nomes[0]].data, o1 = o[nomes[1]].data;
    for (let c = 0; c < 2; c++) {
      const vz = vozDoEspectro(o0, c), t = 3 * 2 * L + c * L, dst = c ? outR : outL;
      for (let i = 0; i < n; i++) dst[s + i] = (vz[i] + o1[t + i]) * sd + m;
    }
    aoProgresso((k + 1) / nSeg);
  }
  return { l: outL, r: outR };
}
