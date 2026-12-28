// FFT e STFT/iSTFT iguais às do torch (normalized=True, center=True, reflexo), para o Demucs.

// FFT radix-2 no lugar (re, im: Float64Array de tamanho potência de 2)
const tabelas = new Map();
function tabela(n) {
  if (tabelas.has(n)) return tabelas.get(n);
  const cos = new Float64Array(n / 2), sin = new Float64Array(n / 2), rev = new Uint32Array(n);
  for (let i = 0; i < n / 2; i++) { cos[i] = Math.cos(2 * Math.PI * i / n); sin[i] = Math.sin(2 * Math.PI * i / n); }
  const bits = Math.log2(n);
  for (let i = 0; i < n; i++) { let r = 0; for (let b = 0; b < bits; b++) r |= ((i >> b) & 1) << (bits - 1 - b); rev[i] = r; }
  const t = { cos, sin, rev }; tabelas.set(n, t); return t;
}
export function fft(re, im, inversa = false) {
  const n = re.length, { cos, sin, rev } = tabela(n);
  for (let i = 0; i < n; i++) { const j = rev[i]; if (j > i) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; } }
  const s = inversa ? 1 : -1;
  for (let tam = 2; tam <= n; tam <<= 1) {
    const meio = tam >> 1, passo = n / tam;
    for (let i = 0; i < n; i += tam) {
      for (let j = 0, k = 0; j < meio; j++, k += passo) {
        const wr = cos[k], wi = s * sin[k];
        const a = i + j, b = a + meio;
        const tr = re[b] * wr - im[b] * wi, ti = re[b] * wi + im[b] * wr;
        re[b] = re[a] - tr; im[b] = im[a] - ti; re[a] += tr; im[a] += ti;
      }
    }
  }
  if (inversa) for (let i = 0; i < n; i++) { re[i] /= n; im[i] /= n; }
}

export const hann = n => { const w = new Float64Array(n); for (let i = 0; i < n; i++) w[i] = 0.5 - 0.5 * Math.cos(2 * Math.PI * i / n); return w; }; // periódica, como torch.hann_window

// reflexo como F.pad(mode='reflect')
export function refletir(x, esq, dir) {
  const n = x.length, y = new Float64Array(n + esq + dir);
  for (let i = 0; i < y.length; i++) {
    let j = i - esq;
    while (j < 0 || j >= n) { if (j < 0) j = -j; if (j >= n) j = 2 * (n - 1) - j; }
    y[i] = x[j];
  }
  return y;
}

// torch.stft(x, nfft, hl, window=hann, normalized=True, center=True, pad_mode='reflect', return_complex)
// devolve {re, im} com forma [nBins][nQuadros] achatada em bins*quadros (bin-major)
export function stft(x, nfft, hl, win = hann(nfft)) {
  const p = refletir(x, nfft / 2, nfft / 2);
  const nq = 1 + Math.floor((p.length - nfft) / hl), nb = nfft / 2 + 1, esc = 1 / Math.sqrt(nfft);
  const re = new Float64Array(nb * nq), im = new Float64Array(nb * nq);
  const fr = new Float64Array(nfft), fi = new Float64Array(nfft);
  for (let q = 0; q < nq; q++) {
    for (let i = 0; i < nfft; i++) { fr[i] = p[q * hl + i] * win[i]; fi[i] = 0; }
    fft(fr, fi);
    for (let b = 0; b < nb; b++) { re[b * nq + q] = fr[b] * esc; im[b * nq + q] = fi[b] * esc; }
  }
  return { re, im, nb, nq };
}

// torch.istft(z, nfft, hl, window=hann, normalized=True, center=True, length)
export function istft({ re, im, nb, nq }, nfft, hl, comprimento, win = hann(nfft)) {
  const total = nfft + hl * (nq - 1), y = new Float64Array(total), env = new Float64Array(total);
  const fr = new Float64Array(nfft), fi = new Float64Array(nfft), esc = Math.sqrt(nfft);
  for (let q = 0; q < nq; q++) {
    for (let b = 0; b < nb; b++) { fr[b] = re[b * nq + q] * esc; fi[b] = im[b * nq + q] * esc; }
    for (let b = 1; b < nfft / 2; b++) { fr[nfft - b] = fr[b]; fi[nfft - b] = -fi[b]; } // simetria (irfft)
    fi[0] = 0; fi[nfft / 2] = 0;
    fft(fr, fi, true);
    const o = q * hl;
    for (let i = 0; i < nfft; i++) { y[o + i] += fr[i] * win[i]; env[o + i] += win[i] * win[i]; }
  }
  const ini = nfft / 2, out = new Float64Array(comprimento);
  for (let i = 0; i < comprimento; i++) { const k = ini + i; out[i] = k < total && env[k] > 1e-11 ? y[k] / env[k] : 0; }
  return out;
}
