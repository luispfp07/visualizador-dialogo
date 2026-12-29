// Das palavras que vão chegando para frases que se podem mostrar.
export function silabas(t) { const m = t.toLowerCase().match(/[aeiouyáéíóúâêôãõàü]+/g); return Math.max(1, m ? m.length : 1); }
const FIM = /[.?!…]["'”’»)]*$/, MAX = 10;

/** Tira de `abertas` as frases que já acabaram: por pontuação, ou por tamanho. A última palavra fica sempre: ainda pode receber pontuação. */
export function partir(abertas) {
  const frases = [];
  for (let i = 0; i < abertas.length - 1;) {
    const w = abertas[i].word;
    if (FIM.test(w) || i + 1 >= MAX || (i >= 5 && /[,;:]$/.test(w))) { frases.push(abertas.splice(0, i + 1)); i = 0; } else i++;
  }
  return frases;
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
