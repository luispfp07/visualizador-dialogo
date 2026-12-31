// O gravador: abre os modelos, liga o microfone à sessão e ao palco, e no fim entrega o som e o diálogo.
// Não conhece a página: quem o usa (o passo Microfone da app e a página microfone.html) mostra o que ele avisa.
import { abrirMicrofone } from './captura.js';
import { Sessao } from './sessao.js';
import { Palco } from './palco.js';
import { mediana, SR } from './medidas.js';

const MB = v => Math.round(v / 1e6), virgula = v => v.toFixed(1).replace('.', ','), maiuscula = t => t[0].toUpperCase() + t.slice(1);

/** Um trabalhador que responde a um pedido de cada vez; os outros esperam. */
function criar(papel, extra, aoAvisar) {
  const w = new Worker(new URL('./ouvir.js', import.meta.url), { type: 'module' }); let vez = Promise.resolve(), resolver = null;
  w.onmessage = ({ data: m }) => { if (m.tipo === 'descarga' || m.tipo === 'aquecer') aoAvisar(m); else if (resolver) { const r = resolver; resolver = null; m.tipo === 'erro' ? r[1](new Error(m.mensagem)) : r[0](m); } };
  w.onerror = e => { if (resolver) { resolver[1](new Error(e.message || 'o trabalhador parou')); resolver = null; } };
  const pedir = (m, t = []) => { const p = vez.then(() => new Promise((a, b) => { resolver = [a, b]; w.postMessage(m, t); })); vez = p.catch(() => {}); return p; };
  return { pedir, aberto: false, pronto: pedir({ tipo: 'preparar', papel, ...extra }), fechar() { w.terminate(); } };
}
const NOMES = { texto: 'a transcrição', vozes: 'as vozes', emocao: 'a emoção' };

export class Gravador {
  /** palco: elemento onde a letra aparece. aoEstado(texto), aoAviso(texto, '' = nenhum), aoMudar(sessao, motivo), aoQuadro(sessao, nivel 0–1). */
  constructor({ palco, local = null, aoEstado = () => {}, aoAviso = () => {}, aoMudar = () => {}, aoQuadro = () => {} }) {
    Object.assign(this, { elemento: palco, local, aoEstado, aoAviso, aoMudar, aoQuadro });
    this.modelos = {}; this.linhas = {}; this.palco = null; this.sessao = null; this.mic = null; this.t0 = 0; this.ultimo = 0; this.lingua = null;
  }
  get aGravar() { return !!this.mic; }
  agora() { return (performance.now() - this.t0) / 1000; }
  /** A transcrição desta língua já está aberta? (As vozes e a emoção podem chegar depois.) */
  pronto(idioma) { return this.lingua === idioma && !!this.modelos.texto?.aberto; }
  estado() { if (!this.mic) this.aoEstado(['texto', 'vozes', 'emocao'].map(k => this.linhas[k]).filter(Boolean).join(' · ')); }
  abrir(papel, extra = {}) {
    const nome = NOMES[papel]; this.linhas[papel] = papel === 'texto' ? `A preparar ${nome}` : `A abrir ${nome}`; this.estado();
    const m = this.modelos[papel] = criar(papel, { local: this.local, ...extra }, a => { this.linhas[papel] = a.tipo === 'aquecer' ? `A aquecer ${nome}` : a.feito < a.total ? `${maiuscula(nome)}: ${MB(a.feito)} de ${MB(a.total)} MB` : `A abrir ${nome}`; this.estado(); });
    m.pronto = m.pronto.then(() => { m.aberto = true; }); return m;
  }
  fecharModelo(papel) { this.modelos[papel]?.fechar(); delete this.modelos[papel]; delete this.linhas[papel]; }
  /** Abre o que falta para esta escolha. Resolve quando se pode falar; as vozes e a emoção continuam a abrir por trás. */
  async preparar({ idioma, vozes, emocao }) {
    this.aoAviso('');
    if (this.lingua !== idioma) { this.fecharModelo('texto'); this.lingua = idioma; }
    try {
      const m = this.modelos.texto ?? this.abrir('texto', { idioma }); await m.pronto;
      await Promise.all([document.fonts.load('100px "Dito"', 'ABÇÃ'), document.fonts.load('100px "Dito Serif"', 'ABÇÃ')]);
      this.palco ??= new Palco(this.elemento); this.linhas.texto = 'Pronto';
    } catch (e) { this.fecharModelo('texto'); this.lingua = null; throw e; }
    if (vozes > 1) this.juntar('vozes', 'distingue as vozes', 'O modelo das vozes não abriu', 'O resto funciona, com uma voz só.'); else if (!this.modelos.vozes?.aberto) this.fecharModelo('vozes'); else delete this.linhas.vozes;
    if (emocao) this.juntar('emocao', 'com emoção', 'A emoção não abriu', 'O resto funciona.'); else if (!this.modelos.emocao?.aberto) this.fecharModelo('emocao'); else delete this.linhas.emocao;
    this.estado();
  }
  juntar(papel, feito, falhou, resto) {
    if (this.modelos[papel]) { if (this.modelos[papel].aberto) this.linhas[papel] = feito; return; }
    const m = this.abrir(papel);
    m.pronto.then(() => { this.linhas[papel] = feito; this.estado(); }, e => { if (this.modelos[papel] !== m) return; this.fecharModelo(papel); this.aoAviso(`${falhou} (${e.message}). ${resto}`); this.estado(); });
  }
  /** Fecha os modelos todos, para libertar memória. */
  largar() { if (this.mic) return; Object.keys(this.modelos).forEach(k => this.fecharModelo(k)); this.lingua = null; }

  async comecar({ idioma, vozes, emocao }) {
    this.aoAviso(''); let s; this.t0 = 0;
    try {
      await this.modelos.texto.pedir({ tipo: 'recomecar' });
      this.mic = await abrirMicrofone(x => { if (!s) return; if (!this.t0) this.t0 = performance.now() - 1000 * x.length / SR; s.receber(x); });
    } catch (e) {
      throw new Error(e.name === 'NotAllowedError' ? 'O browser não deixou usar o microfone. Autoriza-o no ícone à esquerda do endereço e carrega outra vez em Falar.' : e.name === 'NotFoundError' ? 'Não encontrei nenhum microfone neste computador.' : `Não consegui abrir o microfone: ${e.message}`);
    }
    const M = this.modelos; this.comEmocao = emocao; this.palco.limpar();
    s = this.sessao = new Sessao({
      idioma, vozes, agora: () => this.agora(), pedirTexto: (x, final) => M.texto.pedir({ tipo: 'texto', x, final }, [x.buffer]),
      pedirEmocao: async (id, x, a, b) => emocao && M.emocao?.aberto ? (await M.emocao.pedir({ tipo: 'emocao', id, x, a, b }, [x.buffer])).emocao : null,
      pedirVoz: vozes < 2 ? null : async x => M.vozes?.aberto ? (await M.vozes.pedir({ tipo: 'voz', x }, [x.buffer])).e : null,
      aoMudar: ({ motivo, frase }) => { if (this.sessao !== s) return; this.palco.mudar(s.frases, this.agora(), motivo, frase); this.aoMudar(s, motivo); },
      aoErro: e => { console.error(e); this.aoAviso(`Uma passagem falhou: ${e.message}`); },
    });
    window.__sessao = s; requestAnimationFrame(() => this.quadro(s)); return s;
  }
  quadro(s) {
    if (this.sessao !== s) return; requestAnimationFrame(() => this.quadro(s)); const t = this.agora();
    if (this.t0) this.palco.quadro(t, s.silencioDesde);
    if (t - this.ultimo < 0.15 && t >= this.ultimo) return; this.ultimo = t;
    this.aoQuadro(s, this.mic ? Math.max(0, Math.min(1, ((s.curvas.db.at(-1) ?? -90) + 65) / 55)) : 0);
    if (this.mic) this.aoEstado(s.aFalar ? 'A ouvir' : s.aberta ? 'A acabar a frase' : 'À espera que fales');
  }
  /** Para o microfone e espera que a última fala acabe de ser lida. aoFaltar(n): emoções por ler. */
  async parar(aoFaltar = () => {}) {
    const s = this.sessao, mic = this.mic; this.mic = null; this.aoEstado('A acabar a última frase'); await mic.fechar(); s.parar();
    const relogio = setInterval(() => { if (s.acabada && s.aLer) aoFaltar(s.porLer.length + 1); }, 200);
    try { await s.acabar(); } finally { clearInterval(relogio); }
    return s;
  }
  /** Apaga o palco e deixa de o desenhar. */
  limpar() { this.sessao = null; this.palco?.limpar(); }
  /** O som e o diálogo da última gravação. */
  resultado() { const s = this.sessao, d = s.dialogo(s.idioma); d.origem.medicoes = this.medicoes(s); return { dialogo: d, som: wav(s.som.subarray(0, s.n)) }; }

  // O atraso vai do fim da palavra dita até ela aparecer. Só se mostra no fim: a meio, o número muda a cada palavra.
  medicoes(s) {
    const a = [...s.atrasos].sort((x, y) => x - y), q = v => +a[Math.round(v * (a.length - 1))].toFixed(2);
    return a.length ? { transcricao: 'kroko-64', emocao: !!(this.comEmocao && this.modelos.emocao?.aberto), palavras: a.length, atraso_tipico_s: q(0.5), atraso_9_em_10_s: q(0.9), atraso_maximo_s: q(1), leitura_mediana_ms: Math.round(mediana(s.passagens)), leitura_maxima_ms: Math.round(Math.max(...s.passagens)), emocao_mediana_ms: Math.round(mediana(s.temposEmocao) ?? 0), emocoes_lidas: s.temposEmocao.length, vozes: new Set(s.frases.map(f => f.voz)).size, voz_mediana_ms: Math.round(mediana(s.temposVoz) ?? 0), leituras: s.leituras } : null;
  }
}
export const textoAtraso = m => m ? `Atraso típico ${virgula(m.atraso_tipico_s)} s · 9 em 10 palavras até ${virgula(m.atraso_9_em_10_s)} s · máximo ${virgula(m.atraso_maximo_s)} s` : '';
export const textoFaltam = n => n === 1 ? 'A acabar: falta ler a emoção de 1 frase' : `A acabar: falta ler a emoção de ${n} frases`;

/** Som mono a 16 kHz num ficheiro .wav. */
export function wav(x) {
  const b = new DataView(new ArrayBuffer(44 + 2 * x.length)), s = (o, t) => [...t].forEach((c, i) => b.setUint8(o + i, c.charCodeAt(0)));
  s(0, 'RIFF'); b.setUint32(4, 36 + 2 * x.length, true); s(8, 'WAVEfmt '); b.setUint32(16, 16, true); b.setUint16(20, 1, true); b.setUint16(22, 1, true); b.setUint32(24, SR, true); b.setUint32(28, 2 * SR, true); b.setUint16(32, 2, true); b.setUint16(34, 16, true); s(36, 'data'); b.setUint32(40, 2 * x.length, true);
  for (let i = 0; i < x.length; i++) b.setInt16(44 + 2 * i, Math.max(-1, Math.min(1, x[i])) * 32767, true);
  return new Blob([b], { type: 'audio/wav' });
}
