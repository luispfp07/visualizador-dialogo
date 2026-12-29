// O palco ao vivo: usa o motor do lettering tal como está, mas o tempo é o relógio e a frase cresce enquanto se fala.
// Sempre que entra uma palavra (ou chega a emoção) o motor volta a compor a frase; as letras que já lá estavam
// deslizam do sítio e da forma antigos para os novos, em vez de saltarem.
import { criarMotor } from '../motor/motor.js';
import { silabas } from './texto.js';
import { mediana } from './medidas.js';

const PAUSA = 1.5; // silêncio a partir do qual o texto desaparece (o mesmo dos vídeos)
// O motor junta frases seguidas sem ponto final, até 16 palavras (nos vídeos, uma pausa não parte a fala). Ao vivo isso punha a frase
// nova por baixo da anterior e, à 17.ª palavra, partia-as de repente, com as duas em cima uma da outra. Um ponto que se tira logo a seguir evita-o.
const COLA = '.';
const suave = x => 1 - Math.pow(1 - Math.min(1, Math.max(0, x)), 3);
/** Um momento tem o ecrã só para si: a frase parte-se em antes, momento e depois, como o motor faz nos vídeos, mas cada parte à sua hora. */
export function pedacos(f) {
  const L = []; f.palavras.forEach(w => { const u = L.at(-1); if (u && u.momento === !!w.momento) u.palavras.push(w); else L.push({ ...f, de: f, meio: L.length > 0, momento: !!w.momento, momento_tipo: w.momento_tipo ?? null, palavras: [w] }); }); return L;
}
/** O tom e a força das primeiras 60, 30 ou 12 palavras de uma pessoa, ou null se ainda não disse tantas. O tom dobra-se para perto do habitual dela. */
export function modoDeFalar(L) {
  const n = [60, 30, 12].find(k => L.length >= k); if (!n) return null; const P = L.slice(0, n), ref = mediana(P.map(w => w.medidas.tom_hz));
  return P.map(w => { let h = w.medidas.tom_hz; if (h) { while (h > ref * Math.SQRT2) h /= 2; while (h < ref / Math.SQRT2) h *= 2; } return { tom_hz: h, intensidade_bruta: w.intensidade }; });
}
const limpo = w => w.texto.toLowerCase().replace(/[^\p{L}\p{N}']/gu, '');
/** Quantas palavras do início de b repetem o início de a (pelo menos duas, ou todas as que já se ouviram; senão 0). */
export function repetidas(a, b) { let k = 0; while (k < b.palavras.length && k < a.palavras.length && limpo(a.palavras[k]) === limpo(b.palavras[k])) k++; return a.voz === b.voz && (k >= 2 || k === b.palavras.length) && !a.momento && !b.momento && b.palavras[0].mostrada - a.palavras.at(-1).mostrada < 6 ? k : 0; }
const chave = o => o.w.src.k + ':' + o.li;

export class Palco {
  constructor(el) { this.motor = criarMotor(el); this.motor.medirBase(); this.limpar(); }
  limpar() { this.passagem = null; this.primeira = null; this.ultimaMudanca = 0; this.fim = Infinity; this.vazio = true; this.frases = []; this.fluidez = new Map(); this.ecos = new Map(); this.visivel = null; this.proxima = Infinity; this.motor.palco.block.replaceChildren(); }
  /** frases da sessão; agora = segundos; frase = a que recebeu a emoção. As palavras chegam aos molhos: se um molho acaba uma
   * frase e começa outra, a primeira fica no ecrã até à hora da seguinte (senão nunca se viam as últimas palavras dela). */
  mudar(frases, agora, motivo, frase = null) {
    const todas = frases.filter(f => f.palavras?.length).flatMap(pedacos); if (!todas.length) return; this.frases = frases;
    const i = todas.findIndex(f => f.palavras[0].mostrada > agora + 1e-3), n0 = i < 0 ? todas.length : Math.max(1, i), fs = todas.slice(0, n0);
    this.proxima = todas[n0]?.palavras[0].mostrada ?? Infinity; this.visivel = fs.at(-1);
    if (motivo === 'emocao') { if (frase && frase !== this.visivel.de) return; this.ultimaMudanca = agora; }
    const st = this.motor.palco, k0 = this.escala(st), velhas = new Map(this.vazio ? [] : st.letters.map(o => [chave(o), { x: o.cx, y: o.cy, fs: o.fs * k0, ax: o.ax, cor: o.col }]));
    // O modo de falar (que escolhe entre Dito e Dito Serif) aprende-se com as frases anteriores de cada pessoa e só se revê às 12, 30 e 60
    // palavras dela: a letra não muda de família a meio de uma frase, nem anda a saltar. Com menos de 12 palavras, conta como equilibrada.
    const u = fs.at(-1), ditas = {}, vez = {}; for (const f of fs) if (f.de !== u.de) (ditas[f.voz] ??= []).push(...f.palavras);
    const modos = Object.fromEntries(Object.entries(ditas).map(([v, L]) => [v, modoDeFalar(L)]));
    const perfil = (f, w) => { const n = vez[f.voz] = (vez[f.voz] ?? -1) + 1, m = modos[f.voz]; return { ...w.medidas, ...(m ? m[n % m.length] : { tom_hz: null, intensidade_bruta: n % 2 ? 0.325 : 0.675 }) }; };
    this.motor.carregar({ frases: fs.map(f => ({ ...f, palavras: f.palavras.map((w, i) => ({ ...w, texto: f !== u && i === f.palavras.length - 1 ? w.texto + COLA : w.texto, medidas: perfil(f, w), tom: w.medidas.tom_hz, inicio: w.mostrada, fim: w.mostrada + Math.max(0.05, w.prolongar >= 0 ? Math.min(w.fim - w.inicio, 0.25 * silabas(w.texto)) : w.fim - w.inicio), real: [w.inicio, w.fim] })) })), origem: {} });
    this.motor.frases.slice(0, -1).forEach(q => { const w = q.words.at(-1); if (w.raw.endsWith(COLA)) { w.raw = w.raw.slice(0, -1); w.text = w.text.slice(0, -1); } });
    // uma vogal segura não torna a frase lenta (senão todas as letras alargavam e ela não se notava); só depois do ritmo recupera a duração
    this.motor.frases.forEach(q => q.words.forEach(w => { if (w.hold >= 0) { w.end = w.start + w.src.real[1] - w.src.real[0]; q.rate = Math.max(q.rate, 0.5); } }));
    // feito o perfil, cada palavra recupera o seu tom (é ele que a sobe ou desce na linha)
    this.motor.frases.forEach(q => q.words.forEach(w => { w.src.medidas.tom_hz = w.src.tom; }));
    const ps = this.motor.frases, p = ps.at(-1), primeira = p.words[0].src.k;
    // o resto de uma frase partida por um momento não começa por maiúscula
    ps.forEach(q => { const w = q.words[0]; if (q.src.meio && w.text !== w.raw.toUpperCase()) w.text = w.raw; });
    // as linhas partem pelas pausas da voz, não pela hora a que o computador acabou de ouvir cada palavra
    for (const q of ps) q.words.forEach((w, i) => { const s = q.words[i + 1]; w.brk = !!s && (s.src.real[0] - w.src.real[1] >= 0.12 || /[,.;:?!…]$/.test(w.text)); });
    // interrupção: conta o silêncio verdadeiro entre as duas pessoas, não a hora do ecrã
    if (ps.length > 1) ps.at(-2).end = p.start - (p.words[0].src.real[0] - ps.at(-2).words.at(-1).src.real[1]);
    p.until = Infinity; this.atual = p; p.fadeAt = this.fim;
    const nova = this.primeira !== null && this.primeira !== primeira && ps.length > 1;
    this.medirFluidez(ps, p, agora);
    // início repetido ("Eu quero… Eu quero…"): as palavras iguais não voltam a entrar, vão do sítio antigo para o novo. O motor também o faz,
    // mas só se a frase nova já trouxer três palavras; ao vivo chega muitas vezes com duas.
    const eco = nova && agora < this.fim && !this.motor.movimentoReduzido ? repetidas(fs.at(-2), fs.at(-1)) : 0;
    if (eco) {
      const antiga = fs.at(-2); fs.at(-1).palavras.slice(0, eco).forEach((w, i) => { for (let li = 0; li < w.texto.length; li++) { const v = velhas.get(antiga.palavras[i].k + ':' + li); if (v) velhas.set(w.k + ':' + li, v); } });
      this.ecos.set(primeira, eco);
    }
    if (nova && !eco) this.motor.render(p.show - 0.02); // a frase anterior volta ao ecrã por um instante, para a nova nascer das letras dela
    this.motor.render(Math.max(agora, p.show));
    const iguais = this.ecos.get(primeira); if (iguais) { p.words.slice(0, iguais).forEach(w => st.letters.filter(o => o.w === w).forEach(o => { o.start -= 5; })); this.motor.render(Math.max(agora, p.show)); }
    this.primeira = primeira; this.vazio = false; this.passagem = null;
    if ((nova && !eco) || this.motor.movimentoReduzido) return;
    const k = this.escala(st), L = [];
    for (const o of st.letters) {
      const v = velhas.get(chave(o)); if (!v) continue;
      L.push({ o, dx: (v.x - o.cx) / k, dy: (v.y - o.cy) / k, s: v.fs / (o.fs * k), de: v.ax.serif === o.ax.serif ? v.ax : null, para: o.ax });
      if (v.cor !== o.col) { o.el.style.color = v.cor; o.el.getBoundingClientRect(); o.el.style.transition = 'color .6s'; o.el.style.color = o.col; }
    }
    if (L.length) { this.passagem = { t: agora, dur: motivo === 'emocao' ? 0.7 : 0.35, L }; this.mover(agora); }
  }
  /** A fluidez mede-se pelos intervalos da voz, não pela hora a que as palavras apareceram: o motor calcula-a uma vez com os tempos reais e guarda-a. */
  medirFluidez(ps, p, agora) {
    for (const q of ps) if (q !== p && this.fluidez.has(q.words[0].src.k)) q._flu = this.fluidez.get(q.words[0].src.k);
    const h = p.words.map(w => [w.start, w.end]); p.words.forEach(w => { [w.start, w.end] = w.src.real; });
    this.motor.render(Math.max(agora, p.show)); p.words.forEach((w, i) => { [w.start, w.end] = h[i]; });
    this.fluidez.set(p.words[0].src.k, p._flu); this.motor.reiniciar();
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
