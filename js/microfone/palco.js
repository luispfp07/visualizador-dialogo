// O palco ao vivo: usa o motor do lettering tal como está, mas o tempo é o relógio e a frase cresce enquanto se fala.
// Sempre que entra uma palavra (ou chega a emoção) o motor volta a compor a frase; as letras que já lá estavam
// deslizam do sítio e da forma antigos para os novos, em vez de saltarem.
import { criarMotor } from '../motor/motor.js';

const PAUSA = 1.5; // silêncio a partir do qual o texto desaparece (o mesmo dos vídeos)
// O motor junta frases seguidas sem ponto final, até 16 palavras (nos vídeos, uma pausa não parte a fala). Ao vivo isso punha a frase
// nova por baixo da anterior e, à 17.ª palavra, partia-as de repente, com as duas em cima uma da outra. Um ponto que se tira logo a seguir evita-o.
const COLA = '.';
const suave = x => 1 - Math.pow(1 - Math.min(1, Math.max(0, x)), 3);
const chave = o => o.w.src.k + ':' + o.li;

export class Palco {
  constructor(el) { this.motor = criarMotor(el); this.motor.medirBase(); this.limpar(); }
  limpar() { this.passagem = null; this.primeira = null; this.ultimaMudanca = 0; this.fim = Infinity; this.vazio = true; this.frases = []; this.visivel = null; this.proxima = Infinity; this.motor.palco.block.replaceChildren(); }
  /** frases da sessão; agora = segundos; frase = a que recebeu a emoção. As palavras chegam aos molhos: se um molho acaba uma
   * frase e começa outra, a primeira fica no ecrã até à hora da seguinte (senão nunca se viam as últimas palavras dela). */
  mudar(frases, agora, motivo, frase = null) {
    const todas = frases.filter(f => f.palavras?.length); if (!todas.length) return; this.frases = frases;
    const i = todas.findIndex(f => f.palavras[0].mostrada > agora + 1e-3), n0 = i < 0 ? todas.length : Math.max(1, i), fs = todas.slice(0, n0);
    this.proxima = todas[n0]?.palavras[0].mostrada ?? Infinity; this.visivel = fs.at(-1);
    if (motivo === 'emocao') { if (frase && frase !== this.visivel) return; this.ultimaMudanca = agora; }
    const st = this.motor.palco, k0 = this.escala(st), velhas = new Map(this.vazio ? [] : st.letters.map(o => [chave(o), { x: o.cx, y: o.cy, fs: o.fs * k0, ax: o.ax, cor: o.col }]));
    // O modo de falar (que escolhe entre Dito e Dito Serif) aprende-se só com as frases anteriores: assim a letra não
    // muda de família a meio de uma frase. Com menos de 12 palavras ouvidas, a voz conta como equilibrada.
    const antes = fs.slice(0, -1).reduce((n, f) => n + f.palavras.length, 0), sabe = antes >= 12, u = fs.at(-1); let n = 0;
    const perfil = (f, w) => sabe ? (f === u ? { ...w.medidas, tom_hz: null, intensidade_bruta: NaN } : { ...w.medidas, intensidade_bruta: w.intensidade }) : { ...w.medidas, tom_hz: null, intensidade_bruta: n++ % 2 ? 0.325 : 0.675 };
    this.motor.carregar({ frases: fs.map(f => ({ ...f, palavras: f.palavras.map((w, i) => ({ ...w, texto: f !== u && i === f.palavras.length - 1 ? w.texto + COLA : w.texto, medidas: perfil(f, w), tom: w.medidas.tom_hz, inicio: w.mostrada, fim: w.mostrada + Math.max(0.05, w.fim - w.inicio), real: [w.inicio, w.fim] })) })), origem: {} });
    this.motor.frases.forEach(q => { const w = q.words.at(-1); if (w.raw.endsWith(COLA)) { w.raw = w.raw.slice(0, -1); w.text = w.text.slice(0, -1); } });
    // feito o perfil, cada palavra recupera o seu tom (é ele que a sobe ou desce na linha)
    this.motor.frases.forEach(q => q.words.forEach(w => { w.src.medidas.tom_hz = w.src.tom; }));
    const ps = this.motor.frases, p = ps.at(-1), primeira = p.words[0].src.k;
    // as linhas partem pelas pausas da voz, não pela hora a que o computador acabou de ouvir cada palavra
    for (const q of ps) q.words.forEach((w, i) => { const s = q.words[i + 1]; w.brk = !!s && (s.src.real[0] - w.src.real[1] >= 0.12 || /[,.;:?!…]$/.test(w.text)); });
    p.until = Infinity; this.atual = p; p.fadeAt = this.fim;
    const nova = this.primeira !== null && this.primeira !== primeira && ps.length > 1;
    if (nova) this.motor.render(p.show - 0.02); // a frase anterior volta ao ecrã por um instante, para a nova nascer das letras dela
    this.motor.render(Math.max(agora, p.show));
    this.primeira = primeira; this.vazio = false; this.passagem = null;
    if (nova || this.motor.movimentoReduzido) return;
    const k = this.escala(st), L = [];
    for (const o of st.letters) {
      const v = velhas.get(chave(o)); if (!v) continue;
      L.push({ o, dx: (v.x - o.cx) / k, dy: (v.y - o.cy) / k, s: v.fs / (o.fs * k), de: v.ax.serif === o.ax.serif ? v.ax : null, para: o.ax });
      if (v.cor !== o.col) { o.el.style.color = v.cor; o.el.getBoundingClientRect(); o.el.style.transition = 'color .6s'; o.el.style.color = o.col; }
    }
    if (L.length) { this.passagem = { t: agora, dur: motivo === 'emocao' ? 0.7 : 0.35, L }; this.mover(agora); }
  }
  escala(st) { const m = /scale\(([\d.]+)\)/.exec(st.block.style.transform || ''); return m ? +m[1] : 1; }
  mover(agora) {
    const P = this.passagem; if (!P) return; const e = suave((agora - P.t) / P.dur);
    for (const { o, dx, dy, s, de, para } of P.L) {
      if (de) { o.ax = {}; for (const c in para) o.ax[c] = typeof para[c] === 'number' ? (de[c] ?? para[c]) + (para[c] - (de[c] ?? para[c])) * e : para[c]; }
      o.el.style.translate = e < 1 ? `${(dx * (1 - e)).toFixed(2)}px ${(dy * (1 - e)).toFixed(2)}px` : ''; o.el.style.scale = e < 1 ? (s + (1 - s) * e).toFixed(4) : '';
      if (e >= 1) o.ax = para;
    }
    if (e >= 1) this.passagem = null;
  }
  /** Chamado a cada fotograma. silencioDesde: hora real em que a última frase acabou, ou null se ainda se fala. */
  quadro(agora, silencioDesde) {
    if (this.vazio) return;
    if (agora >= this.proxima) this.mudar(this.frases, agora, 'palavras');
    // depois de a emoção chegar, a frase fica mais um pouco para se ver a mudança
    const f = this.atual, visto = f.words.at(-1).start + 0.6, s = this.ultimaMudanca ?? 0;
    // o que já desapareceu não volta só porque a emoção chegou tarde
    if (silencioDesde === null || this.proxima < Infinity) this.fim = Infinity; else if (agora < this.fim + 0.4) this.fim = Math.max(silencioDesde + PAUSA, visto, s + 1.2);
    f.fadeAt = this.fim; this.mover(agora); this.motor.render(Math.max(agora, f.show));
  }
}
