// O que se nota numa palavra ao vivo: a vogal que se segura e os momentos (fortes e calmos).
// Os momentos seguem as regras do caderno (analise/dialogo_voz.py, destacar), mas decidem-se logo que se ouve o que vem a seguir,
// só com o que já foi dito: são raros (3% das palavras, um a cada 10 s) por decisão do Luís.
import { silabas } from './texto.js';
import { mediana } from './medidas.js';

const VOGAL = /[aeiouyáéíóúâêôãõàèìòùäëïöü]/i, ACENTO = /[áéíóúâêôãõà]/i;
/** Grupos de vogais seguidas: o índice da primeira letra de cada um. O u de "que", "gui" não conta. */
export function grupos(t) {
  const g = []; for (let i = 0; i < t.length; i++) if (VOGAL.test(t[i]) && !(i && VOGAL.test(t[i - 1])) ) g.push(/u/i.test(t[i]) && /[qg]/i.test(t[i - 1] || '') && VOGAL.test(t[i + 1] || '') ? i + 1 : i); return g;
}
/** A letra que se segura: a vogal forte da palavra ou, se depois do som parado já não se ouve nada, a última. */
export function letraSegura(t, noFim, idioma = 'pt') {
  const g = grupos(t); if (!g.length) return -1; if (g.length === 1) return g[0];
  const nuas = t.toLowerCase().replace(/[^a-zà-ÿ]/g, ''), muda = idioma === 'en' && /[^aeiouy]e$/.test(nuas) ? g.slice(0, -1) : g;
  if (noFim && VOGAL.test(nuas.at(-1)) && muda.length === g.length) return g.at(-1);
  const i = [...t].findIndex(c => ACENTO.test(c)); if (i >= 0) return i;
  if (idioma === 'en') return g[0];
  return /(r|l|z|x|i|u|is|us|im|um|ins|uns)$/.test(nuas) ? g.at(-1) : g.at(-2);
}

const FUNCAO = new Set(`a an the and or but so of to in on at for by with from as is am are was were be been it its i me my you your he him his she her we us our they them their this that these those
do does did not no yes yeah oh just um uh well then there here what who how why when where if like
o os as um uma uns umas e ou mas de do da dos das em no na nos nas por para com que se é ser és são foi era eu tu ele ela nós vós eles elas te lhe nos vos lhes meu minha teu tua seu sua isto isso aquilo
pelo pela pelos pelas ao aos à às num numa dum duma este esta esse essa aquele aquela
não sim já só lá cá aí aqui ali então pois ah oh hum tá né
i'll i'm i've i'd you'll you're you've you'd we'll we're we've they'll they're they've it's that's there's he's she's let's don't`.split(/\s+/));
const conteudo = t => { const l = t.toLowerCase().replace(/[^\p{L}'-]/gu, ''); return VOGAL.test(l) && !FUNCAO.has(l); };
const st = (a, b) => { let s = 12 * Math.log2(a / b); while (s > 9) s -= 12; while (s < -9) s += 12; return s; };

export const REGRA = { nota: 1, topo: 0.97, intervalo: 10, parte: 0.03, forte: 0.55, calmo: 0.45, pausa: 0.3, dramatica: 0.6 };
export class Momentos {
  constructor() { this.notas = []; this.passos = []; this.ultimo = -Infinity; this.feitos = 0; }
  /** p, antes e depois: { word, a, b, f (força), tom }. calado: s de silêncio já ouvidos depois de p, se for a última palavra. Devolve 'forte', 'calmo' ou null. */
  ler(p, antes, depois, calado = 0) {
    const passo = (p.b - p.a) / silabas(p.word), normal = this.passos.length >= 8 ? mediana(this.passos) : 0.2; this.passos.push(passo);
    const viz = [...antes.slice(-3), ...depois.slice(0, 3)]; if (!viz.length) { this.notas.push(0); return null; }
    const dF = p.f - viz.reduce((s, v) => s + v.f, 0) / viz.length, tons = mediana(viz.map(v => v.tom)), dT = p.tom && tons ? st(p.tom, tons) : 0, longa = passo / normal;
    const u = antes.at(-1), n = depois[0], gA = u ? p.a - u.b : 9, gD = n ? n.a - p.b : calado, fim = gD >= 0.6;
    let nota = Math.max(0, dF) / 0.2 + Math.max(0, dT) / 6 + Math.max(0, longa - 1.3) * (fim ? 0.3 : 0.8) + ([gA, gD].some(g => g >= 0.12 && g < 0.6) ? 0.3 : 0), tipo = null;
    if (conteudo(p.word)) {
      if (u && gA >= REGRA.dramatica && gA < 3 && !/[.?!…,;:]$/.test(u.word) && dF <= 0.08 && p.f < REGRA.forte) { nota = Math.max(nota, 1.5 + Math.min(1, gA / 2)); tipo = 'calmo'; }
      else if (nota >= REGRA.nota && (dF > 0.05 || dT > 1.5) && p.f >= REGRA.forte) tipo = 'forte';
      else if (p.f < REGRA.calmo) {
        const suspensa = Math.min(gA, gD) >= REGRA.pausa, c = Math.max(0, longa - 1.3) * 0.8 + (suspensa ? 0.6 : 0) + Math.max(0, dT) / 6 + Math.max(0, -dF) / 0.3;
        if (c >= REGRA.nota && suspensa) { nota = Math.max(nota, c); tipo = 'calmo'; }
      }
    }
    this.notas.push(nota);
    const N = this.notas.length, topo = [...this.notas].sort((a, b) => a - b)[Math.floor(REGRA.topo * (N - 1))];
    // no princípio ainda não há topo: só conta o que se destaca muito
    if (!tipo || N < 8 || (N < 30 ? nota < 2 : nota < topo) || p.a - this.ultimo < REGRA.intervalo || this.feitos >= 1 + REGRA.parte * N) return null;
    this.ultimo = p.a; this.feitos++; return tipo;
  }
}
