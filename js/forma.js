// A forma com que cada palavra foi dita, para a transcrição: os mesmos eixos que o palco usa, com as maiúsculas e minúsculas do texto.
// Um segundo motor, escondido, compõe uma frase de cada vez (como o cartaz). O que se vê primeiro faz-se logo; o resto, nas folgas.
import { criarMotor } from './motor/motor.js';
import { resolver } from './ajustes.js';
import { FONTES } from './fontes.js';

/** Letras seguidas com os mesmos eixos → um só troço, para a palavra não ficar partida em letras soltas. */
export function trocos(texto, fvs) {
  const ls = [...texto], r = [];
  ls.forEach((c, i) => { const f = fvs[Math.min(i, fvs.length - 1)], u = r.at(-1); if (u && u.fvs === f) u.txt += c; else r.push({ txt: c, fvs: f }); });
  return r;
}
/** Tamanho da palavra em relação ao texto, pela força: um sussurro ainda se lê, um grito não rebenta a linha. */
export const corpo = forca => +(0.84 + 0.36 * Math.max(0, Math.min(1, forca))).toFixed(3);

/** Põe a forma numa palavra da lista, ou tira-a (forma nula). O texto da palavra não muda. */
export function vestir(span, texto, forma) {
  span.classList.toggle('com-forma', !!forma); span.style.fontFamily = forma && forma.fonte !== 'dito' ? FONTES[forma.fonte].familia : '';
  if (!forma) { span.style.fontSize = span.style.fontVariationSettings = ''; span.textContent = texto; return; }
  const ts = trocos(texto, forma.fvs); span.style.fontSize = corpo(forma.forca) + 'em'; span.style.fontVariationSettings = ts.length ? ts[0].fvs : '';
  span.replaceChildren(...ts.map((t, i) => { if (!i) return t.txt; const s = document.createElement('span'); s.textContent = t.txt; s.style.fontVariationSettings = t.fvs; return s; }));
}

/** aoMudar(ids): as frases cuja forma mudou. */
export function criarFormas(aoMudar) {
  let m = null, el = null, vez = 0, prontas = new Map(); // id da frase → [{fonte, forca, fvs} por palavra]
  function compor(d) {
    if (!m) {
      el = document.createElement('div'); el.setAttribute('aria-hidden', 'true'); el.style.cssText = 'position:fixed;left:-9999px;top:0;width:432px;height:540px;visibility:hidden;contain:strict'; document.body.append(el);
      m = criarMotor(el); m.medirBase(); m.definirMovimentoReduzido(false);
    }
    m.definirAjustes(f => resolver(d.ajustes, f)); m.carregar(d);
  }
  return {
    de: id => prontas.get(id) || null,
    /** Refaz a cena. `primeiro`: a frase por onde começar (a que está à vista). */
    refazer(d, primeiro = null) {
      const minha = ++vez, onde = new Map(), falta = new Map(), novas = new Map();
      d.frases.forEach(f => { falta.set(f.id, f.palavras.length); novas.set(f.id, []); f.palavras.forEach((w, i) => onde.set(w, [f.id, i, w])); });
      for (const id of [...prontas.keys()]) if (!novas.has(id)) prontas.delete(id);
      if (!d.frases.length) return;
      compor(d);
      const ordem = m.frases.map((p, i) => i), k = Math.max(0, m.frases.findIndex(p => p.words.some(w => (onde.get(w.src) || [])[0] === primeiro)));
      const fila = [...ordem.slice(k), ...ordem.slice(0, k)];
      const trabalhar = ms => {
        if (minha !== vez) return; const ate = performance.now() + ms, mudou = [];
        do {
          const i = fila.shift(); if (i == null) break; m.parada(i);
          const porPal = new Map(); for (const o of m.palco.letters) { if (!porPal.has(o.w)) porPal.set(o.w, []); porPal.get(o.w).push(o); }
          for (const w of m.frases[i].words) {
            const o = onde.get(w.src), ls = porPal.get(w); if (!o) continue; const [id, n] = o;
            novas.get(id)[n] = ls && ls.length ? { fonte: ls[0].ax.fonte, forca: w.int, fvs: ls.map(x => x.el.style.fontVariationSettings) } : null;
            falta.set(id, falta.get(id) - 1);
            if (!falta.get(id)) { const a = novas.get(id); if (JSON.stringify(a) !== JSON.stringify(prontas.get(id))) { prontas.set(id, a); mudou.push(id); } }
          }
        } while (performance.now() < ate);
        if (mudou.length) aoMudar(mudou);
        if (fila.length) (window.requestIdleCallback || (f => setTimeout(f, 16)))(() => trabalhar(10), { timeout: 200 });
      };
      trabalhar(40);
    },
  };
}
