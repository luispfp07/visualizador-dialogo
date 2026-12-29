// Uma sessão ao microfone: som → fala/silêncio → palavras → força → frases → emoção.
// Não sabe nada do ecrã: chama aoMudar({ motivo }) e guarda as frases com os tempos reais (inicio, fim) e o tempo
// em que cada palavra apareceu (mostrada), todos em segundos desde que se carregou em Falar.
import { Curvas, Forca, DetetorFala, ritmoDe, SR } from './medidas.js';
import { Fala, decidirEmocao } from './texto.js';
import { acertarTempos } from '../analise/modelos.js';

// s de som novo antes de voltar a perguntar; s de fala a partir dos quais se larga o som das frases já fechadas; s a partir dos
// quais se fecha uma frase à força. O Whisper demora mais quanto mais fala relê: sem isto o atraso cresce sem parar numa fala corrida.
const PASSO_MIN = 0.35, LARGAR = 4, FORCAR = 8;

export class Sessao {
  /** pedirTexto(x) → { palavras, ms }; pedirEmocao(id, x, a, b) → rótulos ou null; agora() → s desde o início. */
  constructor({ pedirTexto, pedirEmocao, agora, aoMudar = () => {}, aoErro = () => {} }) {
    Object.assign(this, { pedirTexto, pedirEmocao, agora, aoMudar, aoErro });
    this.curvas = new Curvas(); this.forca = new Forca(); this.detetor = new DetetorFala();
    this.som = new Float32Array(SR * 30); this.n = 0; this.falas = []; this.ocupado = false; this.parada = false;
    this.frases = []; this.aberta = null; this.nId = 1; this.k = 1; this.atrasos = []; this.passagens = []; this.leituras = []; this.emocoes = [];
  }
  get t() { return this.n / SR; }
  get aFalar() { return this.detetor.ativo; }
  /** Quando acabou a última frase (tempo real), ou null se ainda há fala por ler. */
  get silencioDesde() { return this.falas.length || this.aFalar ? null : this.frases.at(-1)?.fim ?? null; }
  receber(x) {
    if (this.parada) return;
    if (this.n + x.length > this.som.length) { const m = new Float32Array(this.som.length * 2); m.set(this.som); this.som = m; }
    this.som.set(x, this.n); this.n += x.length; this.curvas.juntar(x);
    for (const e of this.detetor.ler(this.curvas.db)) {
      if (e.tipo === 'inicio') this.falas.push({ ini: Math.max(e.t, this.falas.at(-1)?.fim ?? 0), fim: null, ouvido: 0, fala: new Fala() });
      else if (this.falas.length) this.falas.at(-1).fim = Math.min(this.t, e.t);
    }
    this.avancar();
  }
  parar() { this.parada = true; const u = this.falas.at(-1); if (u && u.fim === null) u.fim = this.t; this.avancar(); }
  /** Espera que a última fala acabe de ser lida. */
  async acabar() { while (this.ocupado || this.falas.length || this.emocoes.length) await new Promise(r => setTimeout(r, 50)); }

  async avancar() {
    if (this.ocupado || !this.falas.length) return;
    const f = this.falas[0], final = f.fim !== null, ate = final ? f.fim : this.t;
    if (!final && ate - Math.max(f.ini, f.ouvido) < PASSO_MIN) return;
    if (!final && ate - f.ini < 0.7) return; // com menos do que isto o Whisper inventa
    this.ocupado = true; f.ouvido = ate;
    try {
      const x = this.som.slice(Math.floor(f.ini * SR), Math.floor(ate * SR)), r = await this.pedirTexto(x);
      this.passagens.push(r.ms); this.leituras.push([+ate.toFixed(1), +(ate - f.ini).toFixed(1), r.palavras.length, Math.round(r.ms)]); // quando, s de som, palavras, ms
      const certos = acertarTempos(r.palavras, x), hip = r.palavras.map((p, i) => ({ word: p.word, start: p.start + f.ini, end: p.end + f.ini, a: certos[i].start + f.ini, b: certos[i].end + f.ini }));
      this.aplicar(f.fala.passar(hip, final, ate - f.ini > FORCAR, ate), f.fala);
      if (!final && ate - f.ini > LARGAR) { const c = f.fala.cortar(); if (c !== null) f.ini = Math.min(c, ate - 0.2); else if (ate - f.ini > 20) { f.ini = ate - 1; f.fala = new Fala(); this.fecharAberta(); } }
    } catch (e) { this.aoErro(e); }
    if (final) { this.falas.shift(); this.fecharAberta(); }
    this.ocupado = false; this.avancar();
  }
  palavra(p, medidas, todas, antiga, agora) {
    if (!antiga) this.atrasos.push(agora - p.b);
    return { k: antiga ? antiga.k : this.k++, texto: p.word, inicio: +p.a.toFixed(3), fim: +p.b.toFixed(3), intensidade: this.forca.de(medidas, todas), prolongar: -1, momento: false, medidas, mostrada: antiga ? antiga.mostrada : agora };
  }
  aplicar({ frases, mudou }, fala) {
    const agora = this.agora(), mudancas = mudou || frases.length;
    const por = ws => { // as palavras já no ecrã mantêm a hora a que apareceram; as novas entram uma a seguir à outra
      const velhas = this.aberta ? this.aberta.palavras : []; let t = Math.max(agora, (velhas.at(-1)?.mostrada ?? this.frases.at(-1)?.palavras.at(-1)?.mostrada ?? 0) + 0.09);
      const ms = ws.map(p => this.curvas.medir(p.a, p.b));
      const palavras = ws.map((p, i) => { const w = this.palavra(p, ms[i], ms, velhas[i], velhas[i] ? agora : t); if (!velhas[i]) t += 0.09; return w; });
      if (!this.aberta) { this.aberta = { id: 'm' + String(this.nId++).padStart(3, '0'), voz: 'A', emocao: 'neutro', emocao_mistura: { neutro: 1 }, momento: false }; this.frases.push(this.aberta); }
      Object.assign(this.aberta, { palavras, inicio: palavras[0].inicio, fim: palavras.at(-1).fim, ritmo: ritmoDe(palavras) });
    };
    for (const ws of frases) { por(ws); this.fecharAberta(); }
    if (fala.abertas.length) por(fala.abertas);
    if (mudancas) this.aoMudar({ motivo: frases.length ? 'frase' : 'palavras' });
  }
  fecharAberta() {
    const f = this.aberta; if (!f) return; this.aberta = null;
    f.palavras.forEach(w => this.forca.aprender(w.medidas));
    f.palavras.forEach(w => { w.intensidade = this.forca.de(w.medidas); }); // já com esta frase no que se sabe da voz
    f.fechada = this.agora();
    const m = (f.inicio + f.fim) / 2, meia = Math.max((f.fim - f.inicio) / 2 + 0.1, 0.5), a = Math.max(0, m - meia), b = Math.min(this.t, m + meia);
    const p = Promise.resolve(this.pedirEmocao(f.id, this.som.slice(Math.floor(a * SR), Math.ceil(b * SR)), 0, b - a)).then(r => {
      if (!r) return; const e = decidirEmocao(r);
      f.emocao = e.emocao; f.emocao_mistura = e.mistura; f.medidas = { emocao_probabilidades: e.probabilidades, confianca_emocao: e.probabilidades[e.emocao], emotion2vec_bruto: r }; f.sentida = this.agora();
      this.aoMudar({ motivo: 'emocao', frase: f });
    }).catch(e => this.aoErro(e)).finally(() => { this.emocoes = this.emocoes.filter(q => q !== p); });
    this.emocoes.push(p);
  }
  /** O mesmo ficheiro que a análise de um vídeo dá, com os tempos reais: abre-se em Corrigir. */
  dialogo(idioma) {
    let ant = 0;
    const frases = this.frases.filter(f => f.palavras?.length).map(f => { const { fechada, sentida, palavras, ...r } = f, o = { ...r, momento_tipo: null, pausa_antes: +Math.max(0, f.inicio - ant).toFixed(3), palavras: palavras.map(({ k, mostrada, ...w }) => ({ ...w, fim: Math.max(w.fim, w.inicio + 0.05) })), medidas: f.medidas || {} }; ant = f.fim; return o; });
    return { formato: 'dialogo-voz', versao: 1, origem: { ficheiro: 'microfone', idioma, duracao: +this.t.toFixed(3), analise: 'microfone', criado: new Date().toISOString() }, vozes: [{ id: 'A' }], frases };
  }
}
