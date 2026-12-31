// As frases da cena em vetores: um .svg por frase, com a frase inteira, parada, no sítio onde aparece no vídeo.
import { criarMotor } from '../motor/motor.js';
import { resolver } from '../ajustes.js';
import { fontesDaCena } from '../fontes.js';
import { abrirContornos, lerLetras, mover, svg } from './contornos.js';
import { zipBlob } from './zip.js';

/** Nome de ficheiro sem acentos nem sinais: 03_A_sao-tres-da-manha.svg */
export const nomeDaFrase = (i, total, voz, texto) => [String(i + 1).padStart(Math.max(2, String(total).length), '0'), voz, texto.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 40).replace(/^-|-$/g, '')].filter(Boolean).join('_') + '.svg';

/** op: {urls, SW, SH (px do palco), OW, OH (px do ficheiro), t0, t1, tintaDe?, leiaMe(n), cancelado?, aoProgresso?}. Devolve {ficheiro: .zip, n}, ou null se foi cancelado. */
export async function exportarVetores(d, { urls, SW, SH, OW, OH, t0 = 0, t1 = Infinity, tintaDe, leiaMe, cancelado = () => false, aoProgresso = () => {} }) {
  const ct = await abrirContornos(urls, fontesDaCena(d)), el = document.createElement('div');
  el.setAttribute('aria-hidden', 'true'); el.style.cssText = `position:fixed;left:-9999px;top:0;width:${SW}px;height:${SH}px;visibility:hidden`; document.body.append(el);
  try {
    const m = criarMotor(el, { tintaDe }), enc = new TextEncoder(), fs = [];
    m.medirBase(); m.definirMovimentoReduzido(false); m.definirCor(d.ajustes && d.ajustes.cor || { modo: 'voz' }); m.definirAjustes(f => resolver(d.ajustes, f)); m.carregar(d);
    const quais = m.frases.map((p, i) => i).filter(i => m.frases[i].end > t0 && m.frases[i].start < t1);
    for (const [n, i] of quais.entries()) {
      if (cancelado()) return null;
      const p = m.frases[i]; m.parada(i); const ls = lerLetras(m.palco), pals = new Map(); if (!ls.length) continue;
      for (const o of ls) { if (!pals.has(o.palavra)) pals.set(o.palavra, []); pals.get(o.palavra).push({ cor: o.cor, d: mover(ct.letra(o), [OW / SW, 0, 0, OH / SH, 0, 0]) }); }
      const texto = p.words.map(w => w.text).join(' '), usados = new Map();
      const grupos = [...pals].map(([w, formas]) => { const k = (usados.get(w.text) || 0) + 1; usados.set(w.text, k); return { nome: k > 1 ? `${w.text} ${k}` : w.text, formas }; }); // o id não se pode repetir
      fs.push({ nome: nomeDaFrase(n, quais.length, p.v, texto), bytes: enc.encode(svg({ w: OW, h: OH, titulo: `${p.v}: ${texto}`, grupos })) });
      aoProgresso(n + 1, quais.length); await new Promise(r => setTimeout(r, 0));
    }
    if (!fs.length) throw new Error('não há frases neste intervalo');
    if (leiaMe) fs.push({ nome: 'LEIA-ME.txt', bytes: enc.encode(leiaMe(fs.length)) });
    return { ficheiro: zipBlob(fs), n: fs.length - (leiaMe ? 1 : 0) };
  } finally { el.remove(); }
}
