// Quem está a falar: a impressão da voz (WeSpeaker, o mesmo modelo da análise de vídeos) de cada unidade de fala, e a que pessoa pertence.
// Uma unidade são palavras seguidas, até 2 s. Decide-se enquanto se fala, só com o que já se ouviu, e a decisão revê-se a cada bloco.
import { fft } from '../analise/espectro.js';

const N = 512, JAN = 400, PASSO = 160, B = 80, mel = f => 1127 * Math.log(1 + f / 700);
const janela = Float64Array.from({ length: JAN }, (_, i) => 0.54 - 0.46 * Math.cos(2 * Math.PI * i / (JAN - 1)));
const filtros = (() => { const a = mel(20), d = (mel(8000) - a) / (B + 1); return Array.from({ length: B }, (_, b) => { const e = a + b * d, c = e + d, r = c + d, F = []; for (let i = 0; i < N / 2; i++) { const m = mel(i * 16000 / N); if (m > e && m < r) F.push([i, m <= c ? (m - e) / d : (r - m) / d]); } return F; }); })();
/** 80 bandas por cada 10 ms, sem a média (como o WeSpeaker foi treinado) → [dados, quadros]. */
export function bandasDaVoz(x) {
  const T = Math.max(0, 1 + Math.floor((x.length - JAN) / PASSO)), o = new Float32Array(T * B);
  for (let t = 0; t < T; t++) {
    const re = new Float64Array(N), im = new Float64Array(N), s = t * PASSO; let m = 0; for (let i = 0; i < JAN; i++) m += x[s + i] / JAN;
    for (let i = 0; i < JAN; i++) re[i] = 32768 * (x[s + i] - m - 0.97 * (x[s + Math.max(0, i - 1)] - m)) * janela[i];
    fft(re, im); for (let b = 0; b < B; b++) { let e = 0; for (const [i, p] of filtros[b]) e += p * (re[i] ** 2 + im[i] ** 2); o[t * B + b] = Math.log(Math.max(e, 1.19e-7)); }
  }
  for (let b = 0; b < B; b++) { let m = 0; for (let t = 0; t < T; t++) m += o[t * B + b] / T; for (let t = 0; t < T; t++) o[t * B + b] -= m; }
  return [o, T];
}
export async function impressao(ort, sessao, x) {
  const [d, T] = bandasDaVoz(x), r = await sessao.run({ [sessao.inputNames[0]]: new ort.Tensor('float32', d, [1, T, B]) }), e = Array.from(r[sessao.outputNames[0]].data), n = Math.hypot(...e) || 1; return e.map(v => v / n);
}

const parecidas = (a, b) => { let s = 0, x = 0, y = 0; for (let i = 0; i < a.length; i++) { s += a[i] * b[i]; x += a[i] * a[i]; y += b[i] * b[i]; } return s / Math.sqrt(x * y || 1); };
// NOVA: abaixo desta semelhança com todas as vozes conhecidas é outra pessoa (com pelo menos MINIMO s de fala). APRENDE: acima disto a unidade ensina a voz.
// Medido em duas cenas de filme corrigidas de ouvido: a mesma voz dá 0,3 a 0,4, outra voz 0,05 a 0,1.
const NOVA = 0.15, MINIMO = 1.2, APRENDE = 0.2;
export class Vozes {
  constructor(max = 9) { this.max = max; this.ids = new Map(); this.ultima = null; }
  soma(c, menos) { let s = null; for (const [u, v] of c) if (u !== menos) s = s ? s.map((x, i) => x + v[i]) : v; return s; }
  /** u: a unidade (objeto); e: a impressão; d: s de fala. Devolve o id da voz. Voltar a chamar com a mesma unidade corrige a decisão. */
  ler(u, e, d) {
    for (const [id, c] of this.ids) { c.delete(u); if (!c.size && this.ids.size > 1) this.ids.delete(id); }
    const peso = e.map(v => v * d), S = [...this.ids].map(([id, c]) => [id, c.size ? parecidas(this.soma(c), e) : 1]).sort((a, b) => b[1] - a[1]), ant = S.find(s => s[0] === u.antes) || S.find(s => s[0] === this.ultima);
    let [id, s] = S[0] || [null, -1];
    if (!S.length || (s < NOVA && d >= MINIMO && this.ids.size < this.max)) { id = 'ABCDEFGHI'.split('').find(l => !this.ids.has(l)); this.ids.set(id, new Map([[u, peso]])); return this.ultima = id; }
    if (ant && ant[1] > s - (d < 0.6 ? 0.05 : 0.03)) [id, s] = ant; // na dúvida continua a mesma pessoa
    if (s >= APRENDE) this.ids.get(id).set(u, peso); return this.ultima = id;
  }
}
