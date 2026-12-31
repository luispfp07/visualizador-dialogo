// A mesma fala como uma legenda normal: branca, em baixo, igual para um grito e para um sussurro.
// Serve de termo de comparação, no palco e no vídeo lado a lado. O desenho é o mesmo nos dois sítios.
const MAX = 42; // letras por linha, a medida corrente nas legendas de televisão

/** Parte uma fala em legendas de até duas linhas equilibradas. */
export function linhasLegenda(texto, max = MAX) {
  if (String(texto).includes('\n')) return String(texto).split('\n'); // duas vozes ao mesmo tempo: já vem uma por linha
  const ps = String(texto).split(/\s+/).filter(Boolean), t = ps.join(' ');
  if (t.length <= max) return t ? [t] : [];
  let m = null;
  for (let i = 1; i < ps.length; i++) {
    const a = ps.slice(0, i).join(' '), b = ps.slice(i).join(' '), pior = Math.max(a.length, b.length) - (/[,.;:?!…]$/.test(a) ? 4 : 0);
    if (!m || pior < m.pior) m = { pior, l: [a, b] };
  }
  return m ? m.l : [t];
}
/** O texto que uma legenda mostra no instante t. Falas compridas dividem-se em várias, com os tempos das palavras. */
export function legendaEm(d, t) {
  if (!d) return '';
  // duas vozes ao mesmo tempo: uma linha para cada, com travessão, como se faz nas legendas
  const juntas = d.frases.filter(f => t >= f.inicio && t < f.fim), ultima = juntas.at(-1), antes = ultima && juntas.findLast(f => f.voz !== ultima.voz);
  if (antes) return [antes, ultima].map(f => '– ' + parteDa(f, t, MAX - 2)).join('\n');
  const f = d.frases.findLast(f => t >= f.inicio && t < f.fim + 0.3); return f ? parteDa(f, t, MAX * 2) : '';
}
function parteDa(f, t, max) {
  const partes = [[]]; for (const w of f.palavras) { const p = partes.at(-1); if (p.length && [...p, w].map(x => x.texto).join(' ').length > max) partes.push([w]); else p.push(w); }
  return (partes.findLast(p => p.length && t >= p[0].inicio) || partes[0]).map(w => w.texto).join(' ');
}
export function desenharLegenda(ctx, W, H, texto) {
  const ls = linhasLegenda(texto); if (!ls.length) return;
  ctx.save(); let fs = Math.min(H * 0.055, W * 0.06); const por = () => { ctx.font = `500 ${fs}px Arial, Helvetica, sans-serif`; }; por();
  const larga = Math.max(...ls.map(l => ctx.measureText(l).width)); if (larga > W * 0.9) { fs *= W * 0.9 / larga; por(); }
  Object.assign(ctx, { textAlign: 'center', textBaseline: 'alphabetic', lineJoin: 'round', lineWidth: fs * 0.16, strokeStyle: '#000', fillStyle: '#fff' });
  ls.forEach((l, i) => { const y = H * 0.93 - (ls.length - 1 - i) * fs * 1.25; ctx.strokeText(l, W / 2, y); ctx.fillText(l, W / 2, y); }); ctx.restore();
}

export function iniciarLegenda(app) {
  const cv = document.getElementById('palco-legenda'), bt = document.getElementById('ver-legenda'), caixa = document.getElementById('palco-caixa'); let ligada = false, chave = '';
  app.verLegenda = t => {
    if (!ligada || app.ocupado) return;
    const d = Math.min(3, devicePixelRatio || 1), W = Math.round(cv.clientWidth * d), H = Math.round(cv.clientHeight * d), txt = legendaEm(app.dialogo || app.montra, t), k = `${W}|${H}|${txt}`; if (k === chave) return; chave = k;
    cv.width = W; cv.height = H; desenharLegenda(cv.getContext('2d'), W, H, txt);
  };
  app.alternarLegenda = (sim = !ligada) => { if (bt.hidden || !(app.dialogo || app.montra)) return; ligada = sim; cv.hidden = !sim; caixa.classList.toggle('com-legenda', sim); bt.setAttribute('aria-pressed', String(sim)); chave = ''; app.verLegenda(app.t); };
  bt.addEventListener('click', () => app.alternarLegenda());
  app.ouvir((tipo, p) => { if (tipo !== 'passo') return; bt.hidden = p === 'microfone' || p === 'analisar'; if (bt.hidden && ligada) { bt.hidden = false; app.alternarLegenda(false); bt.hidden = true; } });
}
