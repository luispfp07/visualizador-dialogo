// As medidas da voz ao vivo: volume, agudos e tom a cada 10 ms, e a força de cada palavra.
// Os agudos são os do caderno (1–5 kHz face a 50–1000 Hz). O tom é autocorrelação sem o caminho de Viterbi do Praat:
// chega para a mediana de uma palavra. A força compara-se com o normal de quem fala, aprendido enquanto fala.
import { fft } from '../analise/espectro.js';
import { silabas } from './texto.js';

export const SR = 16000, H = 160;
const JAN = 640, N = 2048;
const w = Float64Array.from({ length: JAN }, (_, i) => 0.5 - 0.5 * Math.cos(2 * Math.PI * i / (JAN - 1)));
const autocorr = q => { const re = new Float64Array(N), im = new Float64Array(N); re.set(q); fft(re, im); for (let i = 0; i < N; i++) { re[i] = re[i] ** 2 + im[i] ** 2; im[i] = 0; } fft(re, im, true); return re; };
const acJan = autocorr(w);

// 16 bandas mel entre 100 e 5000 Hz: a forma do som, para saber se a boca está parada na mesma vogal
const BANDAS = 16, bandaDe = Int8Array.from({ length: N / 2 + 1 }, (_, b) => { const m = f => Math.log(1 + f / 700), f = b * SR / N; return f < 100 || f >= 5000 ? -1 : Math.floor(BANDAS * (m(f) - m(100)) / (m(5000) - m(100))); });

/** Uma janela de 40 ms → { db, ag, hz, forma } (hz = 0 sem voz; forma = dB por banda, sem o volume). */
export function medirJanela(x) {
  let m = 0; for (let i = 0; i < JAN; i++) m += x[i]; m /= JAN;
  let e = 0; const re = new Float64Array(N), im = new Float64Array(N);
  for (let i = 0; i < JAN; i++) { const v = x[i] - m; e += v * v; re[i] = v * w[i]; }
  const db = 10 * Math.log10(e / JAN + 1e-10);
  fft(re, im);
  let baixo = 1e-12, alto = 1e-12; const forma = new Float32Array(BANDAS).fill(1e-10);
  for (let b = 0; b <= N / 2; b++) { const f = b * SR / N, p = re[b] ** 2 + im[b] ** 2; if (bandaDe[b] >= 0) forma[bandaDe[b]] += p; if (f >= 50 && f < 1000) baixo += p; else if (f >= 1000 && f < 5000) alto += p; }
  for (let i = 0; i < N; i++) { re[i] = re[i] ** 2 + im[i] ** 2; im[i] = 0; }
  fft(re, im, true);
  let hz = 0, melhor = 0, harmonia = 0;
  const r = l => re[l] / re[0] / (acJan[l] / acJan[0]);
  if (re[0] > 1e-9) for (let l = Math.floor(SR / 500); l <= Math.ceil(SR / 75); l++) {
    const v = r(l); if (v < 0.5 || v < r(l - 1) || v < r(l + 1)) continue;
    const nota = v - 0.03 * Math.log2(l); // entre oitavas parecidas ganha a mais aguda
    if (!hz || nota > melhor) { const a = r(l - 1), c = r(l + 1), d = a - 2 * v + c; melhor = nota; harmonia = Math.min(1, v); hz = SR / (l + (d ? 0.5 * (a - c) / d : 0)); }
  }
  let mf = 0; for (let i = 0; i < BANDAS; i++) mf += (forma[i] = Math.max(-40, 10 * Math.log10(forma[i]))) / BANDAS; for (let i = 0; i < BANDAS; i++) forma[i] -= mf;
  return { db, ag: 10 * Math.log10(alto / baixo), hz, harmonia, forma };
}

/** Curvas que crescem com o som. O quadro i está centrado em i × 10 ms + 20 ms. */
export class Curvas {
  constructor() { this.db = []; this.ag = []; this.hz = []; this.harm = []; this.mexe = []; this.formas = []; this.resto = new Float32Array(0); }
  juntar(x) {
    const y = new Float32Array(this.resto.length + x.length); y.set(this.resto); y.set(x, this.resto.length);
    let i = 0; for (; i + JAN <= y.length; i += H) { const q = medirJanela(y.subarray(i, i + JAN)); this.db.push(q.db); this.ag.push(q.ag); this.hz.push(q.hz); this.harm.push(q.harmonia); this.formas.push(q.forma); const v = this.formas.length > 6 ? this.formas.shift() : null; this.mexe.push(v ? v.reduce((s, x, k) => s + Math.abs(x - q.forma[k]), 0) / BANDAS : 99); }
    this.resto = y.slice(i);
  }
  /** O maior troço entre a e b em que a voz fica parada no mesmo som: { ini, fim } em segundos, ou null. */
  sustento(a, b, mexe = 5) {
    const i1 = Math.min(this.db.length, Math.round((b - 0.02) * 100)); let m = null, ini = -1, bom = -1, pico = -Infinity;
    for (let i = Math.max(0, Math.round((a - 0.02) * 100)); i <= i1; i++) {
      const ok = i < i1 && this.hz[i] > 0 && this.mexe[i] < mexe && this.db[i] > pico - 12;
      if (ok) { if (ini < 0) { ini = i; pico = this.db[i]; } bom = i; pico = Math.max(pico, this.db[i]); }
      else if (ini >= 0 && (i - bom > 3 || i === i1)) { if (!m || bom - ini > m[1] - m[0]) m = [ini, bom]; ini = -1; pico = -Infinity; }
    }
    return m && { ini: Math.max(a, m[0] / 100 - 0.04), fim: m[1] / 100 + 0.02 }; // a forma compara-se com a de 60 ms antes
  }
  medir(a, b) {
    const i0 = Math.max(0, Math.round((a - 0.02) * 100)), i1 = Math.max(i0 + 1, Math.min(this.db.length, Math.round((b - 0.02) * 100) + 1));
    const db = this.db.slice(i0, i1); if (!db.length) return { volume_db: null, agudos_db: null, tom_hz: null, variacao_tom_st: 0, vozeado: null };
    const pico = Math.max(...db), ag = []; let hz = [], ha = 0, voz = 0;
    for (let i = i0; i < i0 + db.length; i++) if (this.db[i] >= pico - 20) { ha++; if (this.hz[i] > 0) voz++; }
    for (let i = i0; i < i0 + db.length; i++) if (this.hz[i] > 0 && this.db[i] >= pico - 12) { hz.push(this.hz[i]); ag.push(this.ag[i]); }
    // o tom salta às vezes uma oitava de um quadro para o outro: dobra-se para perto do tom da palavra, senão parece vibrato
    const m = mediana(hz); hz = hz.map(v => { while (v > m * 1.5) v /= 2; while (v < m / 1.5) v *= 2; return v; });
    const q = [...hz].sort((x, y) => x - y), amp = q.length > 4 ? 12 * Math.log2(q[Math.floor(0.9 * (q.length - 1))] / q[Math.floor(0.1 * (q.length - 1))]) : 0;
    return { volume_db: 10 * Math.log10(db.reduce((s, v) => s + 10 ** (v / 10), 0) / db.length), agudos_db: mediana(ag), tom_hz: mediana(hz), variacao_tom_st: +amp.toFixed(2), vozeado: +(voz / ha).toFixed(3) };
  }
}
export const mediana = a => { const b = a.filter(v => v != null && isFinite(v)).sort((x, y) => x - y), m = b.length >> 1; return b.length ? (b.length % 2 ? b[m] : (b[m - 1] + b[m]) / 2) : null; };
/** Um tom que saltou uma oitava volta para perto do habitual de quem fala; senão qualquer voz parece expressiva. */
export const dobrar = (h, ref) => { if (h && ref) { while (h > ref * Math.SQRT2) h /= 2; while (h < ref / Math.SQRT2) h *= 2; } return h; };
const lim = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));

// O volume pesa mais do que nos vídeos (0,20): lá a mistura do som iguala gritos e falas calmas, ao microfone não.
export const PESOS = { volume: 0.4, agudos: 0.35, tom: 0.25 }, ALCANCE = { volume: 12, agudos: 10, tom: 6 };

/** Aprende o normal de quem fala: 0,5 é a voz habitual, 0 e 1 os extremos. */
export class Forca {
  constructor() { this.ms = []; }
  aprender(m) { this.ms.push(m); }
  /** extra: as medidas da frase que ainda se está a dizer (na 1.ª frase são a única referência). */
  de(m, extra = []) {
    const ref = k => mediana([...this.ms, ...extra].map(x => x[k])) ?? m[k];
    let s = 0, p = 0; const soma = (v, k) => { if (v != null && isFinite(v)) { s += PESOS[k] * lim(0.5 + 0.5 * v / ALCANCE[k]); p += PESOS[k]; } };
    if (m.volume_db != null) soma(m.volume_db - ref('volume_db'), 'volume');
    if (m.agudos_db != null) soma(m.agudos_db - ref('agudos_db'), 'agudos');
    if (m.tom_hz) { let st = 12 * Math.log2(m.tom_hz / ref('tom_hz')); while (st > 9) st -= 12; while (st < -9) st += 12; soma(st, 'tom'); }
    return p ? +(s / p).toFixed(2) : 0.5;
  }
}
/** Ritmo 0–1 como no caderno: 3 sílabas por segundo valem 0, 8 valem 1. */
export function ritmoDe(ws) { let s = 0, d = 0; for (const x of ws) { s += silabas(x.texto); d += x.fim - x.inicio; } return +lim((s / Math.max(0.1, d) - 3) / 5).toFixed(2); }

/** Há fala? Compara o volume com o ruído da sala (percentil 10 dos últimos 10 s). Acaba 0,6 s depois da última fala. */
export class DetetorFala {
  constructor({ acima = 12, piso = -62, silencio = 0.6 } = {}) { Object.assign(this, { acima, piso, silencio, i: 0, seguidos: 0, ultimo: -1, ativo: false, ruido: null, hist: [] }); }
  /** Lê os quadros novos; devolve os acontecimentos: { tipo: 'inicio' | 'fim', t }. */
  ler(db) {
    const ev = [];
    for (; this.i < db.length; this.i++) {
      const v = db[this.i]; this.hist.push(v); if (this.hist.length > 1000) this.hist.shift();
      if (this.i % 25 === 0 || this.ruido === null) { const o = [...this.hist].sort((a, b) => a - b); this.ruido = o[Math.floor(0.1 * (o.length - 1))]; }
      if (this.i < 30) continue; // 0,3 s para ouvir a sala
      // quem começa logo a falar não deixa ouvir a sala: acima de −35 dB é sempre fala
      const alto = v > this.piso && (v > this.ruido + this.acima || v > -35), t = this.i / 100 + 0.02;
      this.seguidos = alto ? this.seguidos + 1 : 0;
      if (alto && (this.ativo || this.seguidos >= 5)) this.ultimo = t;
      if (!this.ativo && this.seguidos >= 5) { this.ativo = true; ev.push({ tipo: 'inicio', t: Math.max(0, t - 0.3) }); }
      else if (this.ativo && t - this.ultimo >= this.silencio) { this.ativo = false; ev.push({ tipo: 'fim', t: this.ultimo + 0.2 }); }
    }
    return ev;
  }
}
