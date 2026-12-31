// A página do microfone sozinha, com o palco no ecrã todo. O modo da app está em js/passos/microfone.js; o que ouve e desenha é o mesmo (gravador.js).
import { Gravador, textoAtraso, textoFaltam } from './gravador.js';

const $ = id => document.getElementById(id), q = new URLSearchParams(location.search);
const local = (q.get('modelos') || '').startsWith('local:') ? q.get('modelos').slice(6) : null; // testes
const seg = v => v.toFixed(1).replace('.', ',') + ' s', avisar = t => { $('aviso').textContent = t; $('aviso').hidden = !t; }, estado = t => { $('estado').textContent = t; };
const opcoes = () => ({ idioma: $('lingua').value, vozes: +$('pessoas').value, emocao: $('com-emocao').checked });
const g = new Gravador({
  palco: $('palco'), local, aoEstado: estado, aoAviso: avisar,
  aoMudar: (s, motivo) => { if (motivo === 'frase') $('transcricao').textContent = s.frases.at(-1).palavras.map(w => w.texto).join(' '); },
  aoQuadro: (s, nivel) => { $('nivel').firstElementChild.style.transform = `scaleX(${nivel.toFixed(3)})`; if (g.aGravar && s.atrasos.length) $('medidor').textContent = 'A medir o atraso; o resultado aparece no fim'; },
});

$('preparar').addEventListener('click', async () => {
  $('preparar').disabled = $('lingua').disabled = true; $('barra').hidden = false;
  try { await g.preparar(opcoes()); $('inicio').hidden = true; $('falar').disabled = false; $('falar').focus(); }
  catch (e) { avisar(`Não consegui preparar a transcrição: ${e.message}`); $('preparar').disabled = $('lingua').disabled = false; $('barra').hidden = true; }
});
$('falar').addEventListener('click', async () => {
  $('falar').disabled = true;
  if (!g.aGravar) {
    $('guardar').hidden = true; $('medidor').textContent = '';
    try { await g.comecar(opcoes()); $('falar').textContent = 'Parar'; } catch (e) { avisar(e.message); }
  } else {
    const s = await g.parar(n => estado(textoFaltam(n))), n = s.frases.length;
    $('falar').textContent = 'Falar'; estado(n ? `${n} ${n === 1 ? 'frase' : 'frases'} em ${seg(s.t)}` : 'Não ouvi nenhuma frase'); $('guardar').hidden = !n; $('medidor').textContent = textoAtraso(g.medicoes(s));
  }
  $('falar').disabled = false;
});
$('guardar').addEventListener('click', () => {
  const nome = 'microfone-' + new Date().toISOString().slice(0, 16).replace(/[T:]/g, '-'), { dialogo, som } = g.resultado();
  for (const [b, f] of [[som, nome + '.wav'], [new Blob([JSON.stringify(dialogo, null, 1)], { type: 'application/json' }), nome + '.dialogo.json']]) { const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = f; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 60000); }
});
