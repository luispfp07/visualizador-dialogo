// Do que o Whisper vai ouvindo para palavras que se podem mostrar. A cada passagem ele volta a escrever tudo desde
// que a fala começou, e muda de ideias; uma palavra só aparece quando duas passagens seguidas concordam nela.
// As que já têm
// 1 s de fala a seguir entram sem esse acordo, para uma dúvida não prender as seguintes. Quando a fala acaba, a última passagem (que ouviu a frase inteira) corrige o que ficou mal na frase aberta.
export const nu = t => t.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
export function silabas(t) { const m = t.toLowerCase().match(/[aeiouyáéíóúâêôãõàü]+/g); return Math.max(1, m ? m.length : 1); }

/** Quantas palavras do início de `hip` correspondem às já ditas (a menor distância de edição). */
export function alinharInicio(ditas, hip) {
  let L = Array.from({ length: hip.length + 1 }, (_, j) => j);
  for (let i = 1; i <= ditas.length; i++) {
    const M = [i]; for (let j = 1; j <= hip.length; j++) M[j] = Math.min(L[j] + 1, M[j - 1] + 1, L[j - 1] + (nu(ditas[i - 1].word) === nu(hip[j - 1].word) ? 0 : 1)); L = M;
  }
  // em caso de empate, ganha o corte que acaba na mesma palavra; depois, o de tamanho mais parecido
  const u = ditas.length && nu(ditas.at(-1).word), custo = j => 10000 * L[j] + (j && nu(hip[j - 1].word) === u ? 0 : 1000) + Math.abs(j - ditas.length);
  let m = 0; for (let j = 1; j <= hip.length; j++) if (custo(j) < custo(m)) m = j;
  return m;
}
const FIM = /[.?!…]["'”’»)]*$/, MAX = 10, CERTA = 1;

/** Uma fala (de silêncio a silêncio), que pode ter várias frases. */
export class Fala {
  constructor() { this.fechadas = []; this.abertas = []; this.anterior = null; }
  /** Recebe uma passagem ([{word, start, end}]). Devolve { frases: fechadas agora, novas, mudou }. */
  passar(hip, final = false, forcar = false, ate = 0) {
    const r = hip.slice(alinharInicio(this.fechadas, hip)); let novas = 0, mudou = false;
    if (final) {
      if (r.length) { mudou = r.length !== this.abertas.length || r.some((p, i) => p.word !== this.abertas[i].word); novas = Math.max(0, r.length - this.abertas.length); this.abertas = r; }
    } else {
      // compara-se só o que vem depois do que já está no ecrã: se o Whisper muda de ideias numa palavra já mostrada,
      // as seguintes não ficam presas à espera (a última passagem corrige-a)
      const ant = this.anterior || [], i0 = alinharInicio(this.abertas, r), a0 = alinharInicio(this.abertas, ant); let n = 0;
      while (i0 + n < r.length && a0 + n < ant.length && nu(r[i0 + n].word) === nu(ant[a0 + n].word)) n++;
      // uma palavra com mais de CERTA segundos de som depois dela já tem contexto: entra mesmo sem acordo
      while (i0 + n < r.length && r[i0 + n].end < ate - CERTA) n++;
      this.anterior = r; const nov = r.slice(i0, i0 + n);
      // no fim do que ouviu, o Whisper põe sempre um ponto: só vale se vier mais alguma coisa a seguir
      const ult = nov.at(-1); if (ult && i0 + n === r.length) nov[nov.length - 1] = { ...ult, word: ult.word.replace(/[.…]+$/, '') };
      // e a palavra que ficou sem ponto recebe-o agora, se afinal a frase acabava ali
      const u = this.abertas.at(-1), v = r[i0 - 1]; if (u && v && nov.length && nu(u.word) === nu(v.word)) u.word = v.word;
      novas = nov.length; mudou = novas > 0; this.abertas.push(...nov);
    }
    const frases = [];
    for (let i = 0; i < this.abertas.length - 1;) {
      const cheia = i + 1 >= MAX, w = this.abertas[i].word;
      if (FIM.test(w) || cheia || (i >= 5 && /[,;:]$/.test(w) && this.abertas.length > MAX)) { frases.push(this.abertas.splice(0, i + 1)); i = 0; } else i++;
    }
    if (!final && forcar && !frases.length && !this.fechadas.length && this.abertas.length > 3) frases.push(this.abertas.splice(0, this.abertas.length - 1));
    if (final && this.abertas.length) frases.push(this.abertas.splice(0));
    if (frases.length) { this.fechadas.push(...frases.flat()); if (!final) this.anterior = this.anterior.slice(alinharInicio(frases.flat(), this.anterior)); }
    return { frases, novas, mudou };
  }
  /** Larga o som das frases já fechadas, para cada passagem ser curta. Devolve o tempo onde recomeçar, ou null. */
  cortar() { const u = this.fechadas.at(-1), p = this.abertas[0]; if (!u || !p) return null; this.fechadas = []; return Math.max(u.end, (u.end + p.start) / 2); }
}

const MAPA = { angry: 'raiva', disgusted: 'nojo', fearful: 'medo', happy: 'alegria', sad: 'tristeza', surprised: 'surpresa' };
/** Emoção do som (rótulos do emotion2vec) → a emoção e a mistura das duas mais prováveis, com as regras do caderno. */
export function decidirEmocao(bruto, limiar = 0.35, minimo = 0.15) {
  const p = { neutro: 0, alegria: 0, tristeza: 0, raiva: 0, medo: 0, surpresa: 0, nojo: 0 }; let s = 0;
  for (const [k, v] of Object.entries(bruto)) { p[MAPA[k] || 'neutro'] += v; s += v; }
  for (const k in p) p[k] = +(p[k] / (s || 1)).toFixed(3);
  const o = Object.keys(p).sort((a, b) => p[b] - p[a]), d2 = v => +v.toFixed(2);
  let emo = o[0]; if (emo !== 'neutro' && p[emo] < limiar) emo = 'neutro';
  if (emo === 'neutro' && o[0] !== 'neutro') { const a = d2(Math.min(p[o[0]], 0.5)); return { emocao: emo, mistura: { neutro: d2(1 - a), [o[0]]: a }, probabilidades: p }; }
  const par = o.slice(0, 2).filter(e => p[e] >= minimo), t = par.reduce((a, e) => a + p[e], 0);
  return { emocao: emo, mistura: Object.fromEntries(par.map(e => [e, d2(p[e] / t)])), probabilidades: p };
}
