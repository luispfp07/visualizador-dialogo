// O ouvido em tempo real: um modelo feito para fala contínua (Kroko, um Zipformer com transdutor). Ao contrário do Whisper,
// ouve cada pedaço de som uma só vez e não muda de ideias: o custo não cresce com o que já se disse, e corre no processador.
// Aqui não há ecrã nem rede: recebe o onnxruntime e os bytes do modelo, e devolve palavras com tempos.
export const SR = 16000, PASSO = 160, JANELA = 400, BANDAS = 80;
const N = 512, QUADRO = 0.04; // cada saída do codificador vale 4 quadros de 10 ms
// Afinado na cena em português corrigida de ouvido e numa gravação em inglês: 30,7 → 28,5% e 11,1 → 10,1% de palavras diferentes.
// CALAR: quanto custa ao modelo não escrever nada (sem isto come sílabas da fala corrida). NIVEL: dB a que se põe a fala alta.
const CALAR = 1.5, NIVEL = -20;
const MEIO = 0.4; // s sem mais letras para se dar uma palavra por acabada

/** Os ficheiros .data do Kroko: blocos seguidos, cada um com o tamanho à frente (cabeçalho JSON, codificador, decodificador, juntor, símbolos). */
export function abrirPacote(bytes) {
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength), p = []; let o = 0;
  while (o + 4 <= bytes.byteLength) { const n = v.getUint32(o, true); o += 4; if (o + n > bytes.byteLength) throw new Error('o modelo da transcrição veio incompleto'); p.push(bytes.subarray(o, o + n)); o += n; }
  if (p.length !== 5) throw new Error('o modelo da transcrição não tem o formato esperado');
  const simbolos = []; for (const l of new TextDecoder().decode(p[4]).split('\n')) { const i = l.lastIndexOf(' '); if (i > 0) simbolos[+l.slice(i + 1)] = l.slice(0, i); }
  return { codificador: p[1], decodificador: p[2], juntor: p[3], simbolos };
}

const janela = Float64Array.from({ length: JANELA }, (_, i) => Math.pow(0.5 - 0.5 * Math.cos(2 * Math.PI * i / (JANELA - 1)), 0.85));
const mel = f => 1127 * Math.log(1 + f / 700);
const filtros = (() => {
  const a = mel(20), d = (mel(SR / 2 - 400) - a) / (BANDAS + 1);
  return Array.from({ length: BANDAS }, (_, b) => { const e = a + b * d, c = e + d, r = c + d, F = []; for (let i = 0; i < N / 2; i++) { const m = mel(i * SR / N); if (m > e && m < r) F.push([i, m <= c ? (m - e) / d : (r - m) / d]); } return F; });
})();
const cos = Float64Array.from({ length: N / 2 }, (_, i) => Math.cos(2 * Math.PI * i / N)), sen = Float64Array.from({ length: N / 2 }, (_, i) => -Math.sin(2 * Math.PI * i / N));
const inv = Uint16Array.from({ length: N }, (_, i) => { let r = 0; for (let b = 0; b < 9; b++) r |= ((i >> b) & 1) << (8 - b); return r; });
const re = new Float64Array(N), im = new Float64Array(N), q = new Float64Array(JANELA);
function fft() {
  for (let t = 2; t <= N; t *= 2) for (let i = 0; i < N; i += t) for (let k = 0, s = N / t; k < t / 2; k++) {
    const a = i + k, b = a + t / 2, c = cos[k * s], d = sen[k * s], x = re[b] * c - im[b] * d, y = re[b] * d + im[b] * c;
    re[b] = re[a] - x; im[b] = im[a] - y; re[a] += x; im[a] += y;
  }
}
/** Energias por banda de um quadro de 25 ms, como o Kaldi as calcula (foi com elas que o modelo aprendeu). */
export function bandas(ler, n, sai, onde) {
  const ini = PASSO * n + PASSO / 2 - JANELA / 2; let m = 0;
  for (let i = 0; i < JANELA; i++) { const j = ini + i; q[i] = ler(j < 0 ? -j - 1 : j); m += q[i]; } m /= JANELA;
  re.fill(0); im.fill(0);
  for (let i = JANELA - 1; i >= 0; i--) re[inv[i]] = (q[i] - m - 0.97 * (q[Math.max(0, i - 1)] - m)) * janela[i];
  fft();
  for (let b = 0; b < BANDAS; b++) { let e = 0; for (const [i, p] of filtros[b]) e += p * (re[i] * re[i] + im[i] * im[i]); sai[onde + b] = Math.log(Math.max(e, 1.1920929e-7)); }
}

const meta = s => Object.fromEntries((s.inputMetadata || []).map(m => [m.name, m]));
export class Ouvinte {
  static async abrir(ort, bytes, opcoes = {}) {
    const p = abrirPacote(bytes), o = { executionProviders: ['wasm'], ...opcoes }, u = new Ouvinte();
    u.ort = ort; u.simbolos = p.simbolos;
    u.cod = await ort.InferenceSession.create(p.codificador, o); u.dec = await ort.InferenceSession.create(p.decodificador, o); u.jun = await ort.InferenceSession.create(p.juntor, o);
    u.T = meta(u.cod).x.shape[1]; u.recomecar(); return u;
  }
  recomecar() {
    this.som = new Float32Array(SR * 4); this.base = 0; this.n = 0; this.quadro = 0; this.saidas = 0; this.simb = []; this.dadas = 0; this.y = [0, 0]; this.d = null; this.estado = {}; this.volumes = [];
    for (const m of this.cod.inputMetadata) if (m.name !== 'x') { const f = m.shape.map(v => typeof v === 'number' ? v : 1), t = f.reduce((a, b) => a * b, 1); this.estado[m.name] = new this.ort.Tensor(m.type, m.type === 'int64' ? new BigInt64Array(t) : new Float32Array(t), f); }
  }
  juntar(x) {
    const fica = Math.max(this.base, PASSO * this.quadro - JANELA); // o som já lido larga-se
    if (this.n + x.length - this.base > this.som.length) { const u = this.som.subarray(fica - this.base, this.n - this.base), m = u.length + x.length > this.som.length / 2 ? new Float32Array(2 * (u.length + x.length)) : new Float32Array(this.som.length); m.set(u); this.som = m; this.base = fica; }
    this.som.set(x, this.n - this.base); this.n += x.length;
  }
  get pronto() { return PASSO * (this.quadro + this.T - 1) + PASSO / 2 + JANELA / 2 <= this.n; }
  /** Junta som e devolve { palavras: novas e completas, anterior: a última já dada, agora com a pontuação, ate: s ouvidos, pendente: há uma palavra a meio, blocos }. */
  async ouvir(x, final = false) {
    this.juntar(x);
    if (final) this.juntar(new Float32Array(Math.round((this.T + 128) * PASSO))); // silêncio para o modelo dizer o que falta
    let blocos = 0; while (this.pronto) { await this.bloco(); blocos++; }
    return { ...this.colher(final), blocos };
  }
  async bloco() {
    const { ort } = this, f = new Float32Array(this.T * BANDAS), ler = j => this.som[j - this.base];
    for (let i = 0; i < this.T; i++) bandas(ler, this.quadro + i, f, i * BANDAS);
    const g = this.ganho(); for (let i = 0; i < f.length; i++) f[i] = Math.max(f[i] + g, -15.9424);
    const r = await this.cod.run({ x: new ort.Tensor('float32', f, [1, this.T, BANDAS]), ...this.estado }), e = r.encoder_out, [, S, D] = e.dims;
    for (const k in this.estado) this.estado[k] = r['new_' + k];
    this.d ??= (await this.dec.run({ y: new ort.Tensor('int64', BigInt64Array.from(this.y, BigInt), [1, 2]) })).decoder_out;
    for (let s = 0; s < S; s++) {
      const l = (await this.jun.run({ encoder_out: new ort.Tensor('float32', e.data.slice(s * D, (s + 1) * D), [1, D]), decoder_out: this.d })).logit.data; let m = 0, melhor = l[0] - CALAR;
      for (let i = 1; i < l.length; i++) if (l[i] > melhor) { m = i; melhor = l[i]; }
      if (m === 0 || m === 2) continue; // 0 = nada; 2 = desconhecido
      this.simb.push([this.simbolos[m], (this.saidas + s) * QUADRO]); this.y = [this.y[1], m];
      this.d = (await this.dec.run({ y: new ort.Tensor('int64', BigInt64Array.from(this.y, BigInt), [1, 2]) })).decoder_out;
    }
    this.saidas += S; this.quadro += 4 * S;
  }
  /** Quem fala longe do microfone ouve-se baixo: sobe-se (até 30 dB) para a fala alta dos últimos 10 s ficar em NIVEL. Em logaritmo, como as bandas. */
  ganho() {
    const V = this.volumes; for (let i = this.quadro * PASSO; i < Math.min(this.n, (this.quadro + 128) * PASSO); i += PASSO) { let e = 0; for (let k = i; k < i + PASSO; k++) e += (this.som[k - this.base] || 0) ** 2; V.push(e / PASSO); }
    V.splice(0, V.length - 1000); const o = [...V].sort((a, b) => b - a), alto = o.slice(0, Math.ceil(o.length / 3)).reduce((s, v) => s + v, 0) / Math.ceil(o.length / 3);
    return Math.max(0, Math.min(30, NIVEL - 10 * Math.log10(alto + 1e-10))) * Math.LN10 / 10;
  }
  colher(final) {
    const ate = this.saidas * QUADRO, todas = palavrasDe(this.simb), n = this.dadas; let k = todas.length;
    // a última palavra pode ainda ir a meio: espera-se por silêncio depois dela ou pelo bloco seguinte
    if (!final && k && ate - todas[k - 1].ultimo < MEIO) k--;
    this.dadas = Math.max(n, k);
    return { palavras: todas.slice(n, k), anterior: n ? todas[n - 1].word : null, ate: Math.min(ate, this.n / SR), pendente: k < todas.length };
  }
}

/** Símbolos ("▁bom", "bo", "m", ",") → palavras com o início do primeiro e do último símbolo. */
export function palavrasDe(simb) {
  const ws = [];
  for (const [t, s] of simb) {
    const novo = t.startsWith('▁'), letra = t.replace('▁', '');
    if (novo || !ws.length) ws.push({ word: letra, start: s, ultimo: s }); else { ws.at(-1).word += letra; if (/[\p{L}\p{N}]/u.test(letra)) ws.at(-1).ultimo = s; }
  }
  return ws.filter(w => /[\p{L}\p{N}]/u.test(w.word));
}
