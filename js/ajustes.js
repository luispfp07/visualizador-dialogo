// Ajustes da expressividade por característica da voz, em três níveis: cena → voz → frase.
// Um nível mais fino ganha ao mais largo, chave a chave. Guardam-se no .json em `ajustes`.

import { eFonte } from './fontes.js';

export const ORIGEM = Object.freeze({
  expressividade: 0.75, // mestre (0–1), o slider da v40
  intensidade: 1, ritmo: 1, melodia: 1, emocao: 1, // multiplicadores 0–2
  fluidez: null, // null = a calculada pela demo; número = fixa (0–0,2)
  fonte: null, // null = a que sai do modo de falar; senão, uma chave de js/fontes.js
  efeitos: Object.freeze({ massa: 1, letra: 1, atropelo: 1, anafora: 1, sussurro: 1 }), // força 0–1
});

const LIMITES = { expressividade: [0, 1], intensidade: [0, 2], ritmo: [0, 2], melodia: [0, 2], emocao: [0, 2], fluidez: [0, 0.2] };
const limitar = (chave, v) => {
  if (v == null) return v;
  if (chave === 'fonte') return eFonte(v) ? v : null;
  if (chave.startsWith('efeitos.')) return Math.min(1, Math.max(0, v));
  const l = LIMITES[chave]; return l ? Math.min(l[1], Math.max(l[0], v)) : v;
};

function camada(ajustes, nivel, alvo) {
  if (!ajustes) return undefined;
  if (nivel === 'cena') return ajustes.cena;
  if (nivel === 'voz') return ajustes.vozes && ajustes.vozes[alvo];
  return ajustes.frases && ajustes.frases[alvo];
}
const alvoDe = (nivel, frase) => nivel === 'voz' ? frase.voz : nivel === 'frase' ? frase.id : null;
const ler = (obj, chave) => chave.split('.').reduce((o, k) => (o == null ? undefined : o[k]), obj);

export function resolver(ajustes, frase) {
  const r = { ...ORIGEM, efeitos: { ...ORIGEM.efeitos } };
  for (const nivel of ['cena', 'voz', 'frase']) {
    const c = camada(ajustes, nivel, alvoDe(nivel, frase));
    if (!c) continue;
    for (const [k, v] of Object.entries(c)) {
      if (k === 'efeitos' && v) { for (const [e, x] of Object.entries(v)) if (e in r.efeitos && x != null) r.efeitos[e] = limitar('efeitos.' + e, x); }
      else if (k in r && v !== undefined) r[k] = limitar(k, v);
    }
  }
  return r;
}

export function origemDe(ajustes, frase, chave) {
  for (const nivel of ['frase', 'voz', 'cena']) {
    if (ler(camada(ajustes, nivel, alvoDe(nivel, frase)), chave) !== undefined) return nivel;
  }
  return 'origem';
}

function copia(a) { return a ? JSON.parse(JSON.stringify(a)) : {}; }
function caminho(a, nivel, alvo, criar) {
  if (nivel === 'cena') { if (criar && !a.cena) a.cena = {}; return a.cena; }
  const grupo = nivel === 'voz' ? 'vozes' : 'frases';
  if (criar) { a[grupo] = a[grupo] || {}; a[grupo][alvo] = a[grupo][alvo] || {}; }
  return a[grupo] && a[grupo][alvo];
}

export function definir(ajustes, nivel, alvo, chave, valor) {
  const a = copia(ajustes), c = caminho(a, nivel, alvo, true);
  const [k, sub] = chave.split('.');
  if (sub) { c[k] = c[k] || {}; c[k][sub] = limitar(chave, valor); } else c[k] = limitar(chave, valor);
  return a;
}

export function repor(ajustes, nivel, alvo, chave) {
  const a = copia(ajustes), c = caminho(a, nivel, alvo, false);
  if (!c) return a;
  if (!chave) { for (const k of Object.keys(c)) delete c[k]; return a; }
  const [k, sub] = chave.split('.');
  if (sub) { if (c[k]) { delete c[k][sub]; if (!Object.keys(c[k]).length) delete c[k]; } } else delete c[k];
  return a;
}
