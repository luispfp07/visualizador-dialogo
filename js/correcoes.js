// Correções do diálogo (as mesmas da demo v40), como funções puras: recebem o diálogo e devolvem uma cópia corrigida.
// Os ajustes de frase seguem o id da frase: ao juntar, ganha a frase que fica; ao cortar, a frase nova herda os ajustes.
import { novoIdFrase } from './dados.js';
import { fraseNova } from './legendas.js';

export const EMOCOES = ['neutro', 'alegria', 'tristeza', 'raiva', 'medo', 'surpresa', 'nojo'];
const copia = o => JSON.parse(JSON.stringify(o));
const r3 = x => +(+x).toFixed(3);

function achar(d, id) {
  const i = d.frases.findIndex(f => f.id === id);
  if (i < 0) throw new Error(`frase ${id} não existe`);
  return [i, d.frases[i]];
}
function retempar(d) {
  d.frases = d.frases.filter(f => f.palavras.length);
  let fimAnt = 0;
  for (const f of d.frases) {
    // min/max e não primeira/última: depois de mexer nos tempos e juntar frases, as palavras podem sobrepor-se
    f.inicio = r3(Math.min(...f.palavras.map(w => w.inicio))); f.fim = r3(Math.max(...f.palavras.map(w => w.fim)));
    f.pausa_antes = r3(Math.max(0, f.inicio - fimAnt)); fimAnt = f.fim;
  }
  return d;
}
function marcarCorrigido(d) { d.origem = { ...(d.origem || {}), corrigido_na_app: new Date().toISOString().slice(0, 19) }; return d; }
function fazer(d, fn) { const n = copia(d); fn(n); return marcarCorrigido(retempar(n)); }
function fraseCom(f, palavras, id) { const n = copia({ ...f, palavras: [] }); n.palavras = palavras; n.id = id; return n; }

export const reescreverPalavra = (d, id, i, texto) => fazer(d, n => {
  const [, f] = achar(n, id); const w = f.palavras[i];
  const partes = String(texto).replace(/\s+/g, ' ').trim().split(' ').filter(Boolean);
  if (!partes.length) return;
  w.revista = true; // quem a escreveu foi uma pessoa: deixa de ser dúvida
  if (partes.length === 1) { w.texto = partes[0]; return; }
  const dur = (w.fim - w.inicio) / partes.length;
  const novas = partes.map((x, k) => ({ ...copia(w), texto: x, inicio: r3(w.inicio + k * dur), fim: r3(w.inicio + (k + 1) * dur), prolongar: -1, ...(k ? { medidas: {} } : {}) }));
  f.palavras.splice(i, 1, ...novas);
});

// Reescrever a frase toda. As palavras que não mudaram ficam com o tempo e a força que tinham;
// as novas repartem o espaço das que substituem (ou metade da palavra vizinha, se foram acrescentadas).
export const reescreverFrase = (d, id, texto) => fazer(d, n => {
  const [, f] = achar(n, id), velhas = f.palavras, novas = String(texto).replace(/\s+/g, ' ').trim().split(' ').filter(Boolean);
  if (!novas.length) return;
  const A = velhas.length, B = novas.length, L = Array.from({ length: A + 1 }, () => new Array(B + 1).fill(0));
  for (let i = A - 1; i >= 0; i--) for (let j = B - 1; j >= 0; j--) L[i][j] = velhas[i].texto === novas[j] ? 1 + L[i + 1][j + 1] : Math.max(L[i + 1][j], L[i][j + 1]);
  const r = []; let i = 0, j = 0;
  while (i < A || j < B) {
    if (i < A && j < B && velhas[i].texto === novas[j]) { r.push(velhas[i++]); j++; continue; }
    const i0 = i, j0 = j; // troço diferente: até à próxima palavra comum
    while ((i < A || j < B) && !(i < A && j < B && velhas[i].texto === novas[j])) { if (j >= B || (i < A && L[i + 1][j] >= L[i][j + 1])) i++; else j++; }
    const tiradas = velhas.slice(i0, i), postas = novas.slice(j0, j); if (!postas.length) continue;
    if (tiradas.length === postas.length) { tiradas.forEach((w, k) => r.push({ ...w, texto: postas[k], revista: true })); continue; }
    let a, b, modelo = tiradas[0];
    if (tiradas.length) { a = tiradas[0].inicio; b = Math.max(...tiradas.map(w => w.fim)); }
    else if (r.length) { modelo = r.at(-1); b = modelo.fim; a = (modelo.inicio + b) / 2; modelo.fim = r3(a); }
    else { modelo = velhas[i]; a = modelo.inicio; b = (a + modelo.fim) / 2; modelo.inicio = r3(b); }
    const passo = (b - a) / postas.length;
    postas.forEach((x, k) => r.push({ ...copia(modelo), texto: x, inicio: r3(a + k * passo), fim: r3(a + (k + 1) * passo), prolongar: -1, momento: false, revista: true, medidas: {} }));
  }
  f.palavras = r;
});

// "está certo": a dúvida sai da lista sem mudar o texto nem a emoção
export const confirmarPalavra = (d, id, i) => fazer(d, n => { achar(n, id)[1].palavras[i].revista = true; });
export const confirmarEmocao = (d, id) => fazer(d, n => { achar(n, id)[1].emocao_revista = true; });

export const apagarFrase = (d, id) => fazer(d, n => {
  const [fi] = achar(n, id); n.frases.splice(fi, 1);
  if (n.ajustes && n.ajustes.frases) delete n.ajustes.frases[id];
});

// Frase escrita à mão, a começar em t: dura ~0,35 s por palavra e pára antes da frase seguinte da mesma voz.
export function novaFrase(d, t, voz, texto) {
  const id = novoIdFrase(d), limpo = String(texto).replace(/\s+/g, ' ').trim();
  if (!limpo) return { d, id: null };
  const seguinte = Math.min(Infinity, ...d.frases.filter(f => f.voz === voz && f.inicio > t + 0.3).map(f => f.inicio));
  const fim = Math.min(t + Math.max(0.6, 0.35 * limpo.split(' ').length), seguinte - 0.05);
  return { id, d: fazer(d, n => { n.frases.push(fraseNova(id, voz, limpo, t, fim)); n.frases.sort((a, b) => a.palavras[0].inicio - b.palavras[0].inicio); }) };
}

// Procurar e substituir em todas as palavras, sem ligar a maiúsculas; a inicial maiúscula mantém-se.
const fuga = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
export function substituir(d, procura, por) {
  const re = new RegExp(fuga(procura.trim()), 'giu'); let n = 0;
  if (!procura.trim()) return { d, n };
  const novo = fazer(d, x => {
    for (const f of x.frases) for (const w of f.palavras) {
      const t = w.texto.replace(re, m => m[0] !== m[0].toLowerCase() && por ? por[0].toUpperCase() + por.slice(1) : por).trim();
      if (t !== w.texto && t) { w.texto = t; w.revista = true; n++; }
    }
  });
  return { d: n ? novo : d, n };
}

export const apagarPalavra = (d, id, i) => fazer(d, n => { achar(n, id)[1].palavras.splice(i, 1); });

export const mudarVoz = (d, id, voz) => fazer(d, n => { achar(n, id)[1].voz = voz; });

export const mudarEmocao = (d, id, e1, e2 = null, peso = 0.3) => fazer(d, n => {
  const [, f] = achar(n, id); const k = Math.min(0.5, Math.max(0.1, peso));
  f.emocao = e1; f.emocao_revista = true;
  f.emocao_mistura = e2 && e2 !== e1 ? { [e1]: +(1 - k).toFixed(2), [e2]: +k.toFixed(2) } : { [e1]: 1 };
});

export const marcarMomento = (d, id, tipo) => fazer(d, n => {
  const [, f] = achar(n, id);
  f.momento = !!tipo; f.momento_tipo = tipo || null;
  for (const w of f.palavras) { w.momento = !!tipo; if (tipo) w.momento_tipo = tipo; else delete w.momento_tipo; }
});

export const momentoNaPalavra = (d, id, i, tipo) => fazer(d, n => {
  const [fi, f] = achar(n, id);
  const antes = f.palavras.slice(0, i), w = f.palavras[i], depois = f.palavras.slice(i + 1);
  const lista = [];
  const base = { ...f, momento: false, momento_tipo: null };
  if (antes.length) lista.push(fraseCom(base, antes, f.id));
  const idM = antes.length ? novoIdFrase({ frases: [...n.frases, ...lista] }) : f.id;
  w.momento = true; w.momento_tipo = tipo;
  lista.push(fraseCom({ ...base, momento: true, momento_tipo: tipo }, [w], idM));
  if (depois.length) lista.push(fraseCom(base, depois, novoIdFrase({ frases: [...n.frases, ...lista] })));
  n.frases.splice(fi, 1, ...lista);
  herdarAjustes(n, f.id, lista.map(x => x.id));
});

export const juntarComAnterior = (d, id) => fazer(d, n => {
  const [fi, f] = achar(n, id);
  if (fi === 0) return;
  const ant = n.frases[fi - 1];
  ant.palavras.push(...f.palavras);
  n.frases.splice(fi, 1);
  const af = n.ajustes && n.ajustes.frases;
  if (af && af[id]) { if (!af[ant.id]) af[ant.id] = af[id]; delete af[id]; }
});

export const cortarFrase = (d, id, i) => fazer(d, n => {
  const [fi, f] = achar(n, id);
  if (i <= 0 || i >= f.palavras.length) return;
  const nova = fraseCom(f, f.palavras.splice(i), novoIdFrase(n));
  n.frases.splice(fi + 1, 0, nova);
  herdarAjustes(n, f.id, [nova.id]);
});

// Mudar o início e o fim de uma frase: as palavras esticam ou encolhem na mesma proporção.
export const ajustarTempo = (d, id, inicio, fim) => fazer(d, n => {
  const [, f] = achar(n, id);
  const a0 = f.palavras[0].inicio, b0 = f.palavras[f.palavras.length - 1].fim;
  const a = Math.max(0, +inicio), b = Math.max(a + 0.1, +fim), k = (b - a) / Math.max(1e-6, b0 - a0);
  for (const w of f.palavras) { w.inicio = r3(a + (w.inicio - a0) * k); w.fim = r3(a + (w.fim - a0) * k); }
  // a ordem das frases segue o tempo
  n.frases.sort((x, y) => x.palavras[0].inicio - y.palavras[0].inicio);
});

function herdarAjustes(n, de, para) {
  const af = n.ajustes && n.ajustes.frases;
  if (!af || !af[de]) return;
  for (const id of para) if (id !== de && !af[id]) af[id] = copia(af[de]);
}

// Dúvidas da análise, da menor confiança para a maior: palavras mal ouvidas e emoções incertas.
// A confiança do alinhamento é baixa em palavras curtas mesmo quando estão certas ("I", "at"): só contam palavras com 3+ letras.
// Limites propostos a 17 dez (Hereditary: ~20 dúvidas em 318 palavras e 67 frases); afinar com o uso.
const letras = t => (String(t).match(/\p{L}/gu) || []).length;
export function duvidas(d, limites = { palavra: 0.2, emocao: 0.3 }) {
  const r = [];
  for (const f of d.frases) {
    f.palavras.forEach((w, i) => {
      const c = w.medidas && w.medidas.confianca_transcricao;
      if (!w.revista && c != null && c < limites.palavra && letras(w.texto) >= 3) r.push({ idFrase: f.id, iPal: i, tipo: 'palavra', confianca: c });
    });
    const ce = f.medidas && f.medidas.confianca_emocao;
    if (!f.emocao_revista && ce != null && ce < limites.emocao) r.push({ idFrase: f.id, iPal: null, tipo: 'emocao', confianca: ce });
  }
  return r.sort((a, b) => a.confianca - b.confianca);
}
