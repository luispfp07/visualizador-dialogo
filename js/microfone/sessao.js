// Uma sessão ao microfone: som → palavras → força → frases → emoção.
// Não sabe nada do ecrã: chama aoMudar({ motivo }) e guarda as frases com os tempos reais (inicio, fim) e o tempo
// em que cada palavra apareceu (mostrada), todos em segundos desde que se carregou em Falar.
import { Curvas, Forca, DetetorFala, ritmoDe, mediana, SR } from './medidas.js';
import { partir, decidirEmocao } from './texto.js';
import { Momentos, letraSegura } from './momentos.js';
import { acertarTempos } from '../analise/modelos.js';

// PAUSA: s de silêncio que fecham uma frase. TARDE: o modelo marca cada palavra ~0,27 s depois de ela começar
// (mediana nas duas cenas de teste, contra os tempos já acertados da análise); o fim corta-se pelo volume.
// RESPIRO: s que a última palavra de uma frase fica no ecrã antes de entrar a seguinte. JANELA: s de som em que se lê a emoção a meio da fala.
const PAUSA = 0.8, RESPIRO = 0.4, JANELA = 2.5, TARDE = { inicio: 0.27, fim: 0, rel_db: 20, piso_db: 30 };
// SEGURA: s com a boca parada no mesmo som (e vezes o habitual de quem fala) para a letra se prolongar. Nas gravações de teste: 2% das palavras a falar, 30% a cantar.
// SUSSURRO: parte da frase sem voz e dB abaixo do habitual. Fala baixa tem voz, por isso não conta. ESPERA: s que um momento fica sozinho no ecrã.
const SEGURA = { s: 0.45, vezes: 2.2 }, SUSSURRO = { sem_voz: 0.68, abaixo: 10 }, ESPERA = 0.9;

/** Média pesada de leituras da emoção: [[peso, rótulos]]. */
function media(L) { const o = {}, s = L.reduce((a, q) => a + q[0], 0); for (const [p, r] of L) for (const k in r) o[k] = (o[k] || 0) + p * r[k] / s; return o; }

export class Sessao {
  /** pedirTexto(x, final) → { palavras, anterior, ate, pendente, blocos, ms }; pedirEmocao(id, x, a, b) → rótulos ou null; agora() → s desde o início. */
  constructor({ idioma = 'pt', pedirTexto, pedirEmocao, agora, aoMudar = () => {}, aoErro = () => {} }) {
    Object.assign(this, { idioma, pedirTexto, pedirEmocao, agora, aoMudar, aoErro });
    this.curvas = new Curvas(); this.forca = new Forca(); this.detetor = new DetetorFala();
    this.som = new Float32Array(SR * 30); this.n = 0; this.enviado = 0; this.ocupado = false; this.parada = false; this.acabada = false;
    this.abertas = []; this.frases = []; this.aberta = null; this.nId = 1; this.k = 1; this.atrasos = []; this.passagens = []; this.leituras = []; this.porLer = []; this.aLer = false; this.novo = false; this.temposEmocao = []; this.sentidas = []; this.animo = null;
    this.ditas = []; this.nSom = 0; this.nMomento = 0; this.momentos = new Momentos(); this.parados = [];
  }
  get t() { return this.n / SR; }
  get aFalar() { return this.detetor.ativo; }
  /** Quando acabou a última frase (tempo real), ou null se ainda há fala por ler. */
  get silencioDesde() { return this.aberta || this.aFalar ? null : this.frases.at(-1)?.fim ?? null; }
  receber(x) {
    if (this.parada) return;
    if (this.n + x.length > this.som.length) { const m = new Float32Array(this.som.length * 2); m.set(this.som); this.som = m; }
    this.som.set(x, this.n); this.n += x.length; this.curvas.juntar(x); this.detetor.ler(this.curvas.db);
    this.avancar();
  }
  parar() { this.parada = true; this.avancar(); }
  /** Espera que a última fala acabe de ser lida. */
  async acabar() { while (this.ocupado || !this.acabada || this.aLer) await new Promise(r => setTimeout(r, 50)); }

  async avancar() {
    if (this.ocupado || this.acabada || (this.enviado === this.n && !this.parada)) return;
    this.ocupado = true; const final = this.parada, x = this.som.slice(this.enviado, this.n); this.enviado = this.n;
    try {
      const r = await this.pedirTexto(x, final);
      if (r.blocos) { this.passagens.push(r.ms); this.leituras.push([+r.ate.toFixed(1), r.blocos, r.palavras.length, Math.round(r.ms)]); } // s ouvidos, blocos, palavras, ms
      this.entrar(r); if (r.blocos && !final) { this.novo = true; this.lerEmocao(); }
    } catch (e) { this.aoErro(e); }
    if (final) { this.abertas = []; this.fecharAberta(); this.acabada = true; }
    this.ocupado = false; this.avancar();
  }
  entrar({ palavras, anterior, ate, pendente }) {
    // a pontuação chega às vezes no bloco seguinte ao da palavra
    let mudou = false; const u = this.ultima;
    if (u && anterior && anterior !== u.word) { u.word = anterior; const w = (this.aberta || this.frases.at(-1)).palavras.at(-1); w.texto = anterior; mudou = true; }
    if (palavras.length) {
      const a = Math.max(0, palavras[0].start - 1), som = this.som.subarray(Math.floor(a * SR), this.n);
      const hip = palavras.map((p, i) => ({ word: p.word, start: p.start - a, end: Math.max(p.start - a + 0.05, Math.min(p.ultimo, (palavras[i + 1]?.start ?? Infinity) - TARDE.inicio) - a) }));
      let ant = this.ultima?.b0 ?? 0;
      acertarTempos(hip, som, TARDE).forEach((p, i) => {
        const ini = Math.max(ant, p.start + a), nova = { word: palavras[i].word, a: ini, b: Math.max(p.end + a, ini + 0.05), segura: -1, momento: null, mostrada: null }; nova.b0 = ant = nova.b;
        this.ditas.push(nova); this.ultima = nova;
        if (this.abertas.length && nova.a - this.abertas.at(-1).b >= PAUSA) { this.notar(ate, pendente, true); this.fechar(this.abertas.splice(0)); }
        this.abertas.push(nova);
      });
    }
    if (this.notar(ate, pendente)) mudou = true;
    const frases = partir(this.abertas); for (const ws of frases) this.fechar(ws);
    if (this.abertas.length && (palavras.length || mudou)) this.por(this.abertas);
    let calou = false;
    // só se fecha depois de lida toda a fala que se ouviu, e sem palavras a meio
    if (this.aberta && !this.aFalar && !pendente && ate >= this.detetor.ultimo && ate - this.ultima.b >= PAUSA) { if (this.notar(ate, false, true)) this.por(this.abertas); this.abertas = []; this.fecharAberta(); calou = true; }
    if (mudou || palavras.length || calou) this.aoMudar({ motivo: frases.length || calou ? 'frase' : 'palavras' });
  }
  /** Letras seguras e momentos das palavras de que já se ouviu o suficiente. Devolve se mudou alguma que já estava no ecrã. */
  notar(ate, pendente, fecha = false) {
    const D = this.ditas; let mudou = false;
    for (let i = this.nSom; i < D.length; i++) {
      // a última palavra pode ainda estar a ser dita: volta-se a medir em cada bloco
      const p = D[i], n = D[i + 1], q = this.curvas.sustento(p.a - 0.05, Math.min(p.a + 6, n ? n.a : ate - 0.1)), d = q && q.ini <= p.b0 + 0.12 ? q.fim - q.ini : 0;
      const sim = d >= Math.max(SEGURA.s, this.parados.length >= 10 ? SEGURA.vezes * mediana(this.parados) : 0), b = sim ? Math.max(p.b0, q.fim) : p.b0, segura = sim ? letraSegura(p.word, this.calou(q.fim, n ? n.a : ate), this.idioma) : -1;
      if (p.mostrada !== null && (segura !== p.segura || b - p.b > 0.2)) mudou = true;
      Object.assign(p, { b, segura, medidas: this.curvas.medir(p.a, b) }); if (n) { this.parados.push(d); this.nSom = i + 1; }
    }
    const ms = this.abertas.map(p => p.medidas), le = p => ({ word: p.word, a: p.a, b: p.b, f: this.forca.de(p.medidas, ms), tom: p.medidas.tom_hz });
    for (; this.nMomento < D.length; this.nMomento++) {
      const i = this.nMomento, p = D[i], calado = fecha || !pendente && this.detetor.ultimo <= p.b + 0.15 ? this.t - p.b : 0; if (!D[i + 1] && calado < 0.35) break;
      p.momento = this.momentos.ler(le(p), D.slice(Math.max(0, i - 3), i).map(le), D.slice(i + 1, i + 4).map(le), calado);
      if (p.momento && p.mostrada !== null) { p.mostrada = null; mudou = true; } // já se via: volta a entrar, agora sozinha
    }
    return mudou;
  }
  /** Depois de t, e até b, já não se ouve nada? */
  calou(t, b) { const c = this.curvas.db, i = Math.round(t * 100), pico = Math.max(...c.slice(Math.max(0, i - 30), i)); let n = 0; for (let k = i + 3; k < Math.min(c.length, b * 100, i + 60); k++) if (c[k] > pico - 25) n++; return n < 8; }
  palavra(p, todas) {
    p.k ??= this.k++;
    return { k: p.k, texto: p.word, inicio: +p.a.toFixed(3), fim: +p.b.toFixed(3), intensidade: this.forca.de(p.medidas, todas), prolongar: p.segura, momento: !!p.momento, ...(p.momento && { momento_tipo: p.momento }), medidas: p.medidas, mostrada: p.mostrada };
  }
  /** Põe na frase aberta as palavras dadas; as que já estão no ecrã mantêm a hora a que apareceram, as novas entram uma a seguir à outra. */
  por(ws) {
    const agora = this.agora(), ms = ws.map(p => p.medidas);
    ws.forEach((p, i) => {
      if (p.mostrada !== null) return; const u = this.ditas[this.ditas.indexOf(p) - 1];
      p.mostrada = Math.max(agora, u ? u.mostrada + (u.momento ? ESPERA : p.momento || !i ? RESPIRO : 0.09) : 0);
      if (!p.k) this.atrasos.push(p.mostrada - p.b);
    });
    const palavras = ws.map(p => this.palavra(p, ms));
    if (!this.aberta) { this.aberta = { id: 'm' + String(this.nId++).padStart(3, '0'), voz: 'A', emocao: 'neutro', emocao_mistura: { neutro: 1 }, momento: false, sussurro: false }; if (this.animo) this.vestir(this.aberta, this.animo); this.frases.push(this.aberta); }
    Object.assign(this.aberta, { palavras, inicio: palavras[0].inicio, fim: palavras.at(-1).fim, ritmo: ritmoDe(palavras) });
    this.aberta.sussurro = this.sussurrada(this.aberta, 2);
  }
  /** Sussurro é a frase quase toda sem voz e bem mais baixa do que o habitual (se ainda não se conhece a voz, conta só a falta de voz). */
  sussurrada(f, minimo) {
    const P = f.palavras, d = P.reduce((s, w) => s + w.fim - w.inicio, 0), sem = P.reduce((s, w) => s + (1 - (w.medidas.vozeado ?? 1)) * (w.fim - w.inicio), 0) / d, sabe = this.forca.ms.length >= 8;
    return P.length >= (sabe ? minimo : 3) && sem >= SUSSURRO.sem_voz + (sabe ? 0 : 0.04) && (!sabe || mediana(this.forca.ms.map(m => m.volume_db)) - mediana(P.map(w => w.medidas.volume_db)) >= SUSSURRO.abaixo);
  }
  fechar(ws) { this.por(ws); this.fecharAberta(); }
  fecharAberta() {
    const f = this.aberta; if (!f) return; this.aberta = null;
    f.sussurro = this.sussurrada(f, 1);
    if (!f.sussurro) f.palavras.forEach(w => this.forca.aprender(w.medidas)); // o sussurro não é a voz habitual
    f.palavras.forEach(w => { w.intensidade = this.forca.de(w.medidas); }); // já com esta frase no que se sabe da voz
    f.fechada = this.agora();
    this.porLer.push(f); this.lerEmocao();
  }
  /** Lê uma emoção de cada vez. Primeiro o que se está a dizer agora (é isso que se vê), depois as frases já acabadas. */
  async lerEmocao() {
    if (this.aLer) return; this.aLer = true;
    try {
      for (;;) {
        const b = Math.min(this.t, this.detetor.ultimo + 0.2), a = Math.max(0, b - JANELA);
        if (this.novo && this.aFalar && !this.parada && b - a >= 1) { this.novo = false; await this.lerAgora(a, b); }
        else if (this.porLer.length) await this.lerFrase(this.porLer.shift());
        else break;
      }
    } finally { this.aLer = false; }
  }
  async pedaco(id, a, b) { const t = performance.now(); try { const r = await this.pedirEmocao(id, this.som.slice(Math.floor(a * SR), Math.floor(b * SR)), 0, b - a); this.temposEmocao.push(performance.now() - t); return r; } catch (e) { this.aoErro(e); return null; } }
  async lerAgora(a, b) {
    const r = await this.pedaco('ao-vivo', a, b), antes = this.sentidas.at(-1); if (!r) return; this.sentidas.push({ a, b, r });
    this.animo = this.animo && a - antes.b < PAUSA ? media([[1, this.animo], [1, r]]) : r; // depois de uma pausa recomeça-se
    const f = this.aberta; if (f && this.vestir(f, this.animo)) this.aoMudar({ motivo: 'emocao', frase: f });
  }
  async lerFrase(f) {
    const m = (f.inicio + f.fim) / 2, meia = Math.max((f.fim - f.inicio) / 2 + 0.1, 0.5), r = await this.pedaco(f.id, Math.max(0, m - meia), Math.min(this.t, m + meia)); if (!r) return;
    // uma leitura só dá certezas falsas: mexer 0,1 s na janela muda a emoção de 14% das frases. Junta-se a média das que se fizeram enquanto era dita.
    const perto = this.sentidas.map(q => [(Math.min(f.fim, q.b) - Math.max(f.inicio, q.a)) / Math.min(JANELA, f.fim - f.inicio), q.r]).filter(q => q[0] > 0.2), e = decidirEmocao(media([[1, r], ...perto]));
    f.emocao = e.emocao; f.emocao_mistura = e.mistura; f.medidas = { emocao_probabilidades: e.probabilidades, confianca_emocao: e.probabilidades[e.emocao], emotion2vec_bruto: r }; f.sentida = this.agora();
    this.aoMudar({ motivo: 'emocao', frase: f });
  }
  /** Dá a uma frase a emoção do momento. Devolve se a mudança chega para se ver. */
  vestir(f, r) {
    const e = decidirEmocao(r), muda = e.emocao !== f.emocao || Object.keys({ ...e.mistura, ...f.emocao_mistura }).some(k => Math.abs((e.mistura[k] || 0) - (f.emocao_mistura[k] || 0)) >= 0.15);
    if (muda) { f.emocao = e.emocao; f.emocao_mistura = e.mistura; } return muda;
  }
  /** O mesmo ficheiro que a análise de um vídeo dá, com os tempos reais: abre-se em Corrigir. */
  dialogo(idioma) {
    let ant = 0;
    const frases = this.frases.filter(f => f.palavras?.length).map(f => { const { fechada, sentida, palavras, ...r } = f, o = { ...r, momento_tipo: null, pausa_antes: +Math.max(0, f.inicio - ant).toFixed(3), palavras: palavras.map(({ k, mostrada, ...w }) => ({ ...w, fim: Math.max(w.fim, w.inicio + 0.05) })), medidas: f.medidas || {} }; ant = f.fim; return o; });
    return { formato: 'dialogo-voz', versao: 1, origem: { ficheiro: 'microfone', idioma, duracao: +this.t.toFixed(3), analise: 'microfone', criado: new Date().toISOString() }, vozes: [{ id: 'A' }], frases };
  }
}
