// Passo Analisar · o vídeo vira .dialogo.json no próprio browser (modelos do teste de 17 dez, regras do caderno).
import { CAPACIDADES } from '../capacidades.js';
import { guardarLocal } from '../historico.js';

const $ = id => document.getElementById(id);
const min = s => s < 90 ? `${Math.max(1, Math.round(s))} s` : `${Math.round(s / 60)} min`;
// medido: ~2,5× a duração da cena num portátil de 4 núcleos, sem contar a 1.ª descarga
const ESTIMATIVA = (dur, isolar) => dur * (isolar ? 2.6 : 1.6);
export const chaveAnalise = (nome, dur) => `analise|${nome}|${Math.round(dur)}`; // segundos inteiros: a duração do som e a do vídeo diferem em centésimos

export function iniciarAnalisar(app) {
  let corrida = null, som = null;

  function info() {
    const v = app.video;
    if (!v.nome) { $('an-info').textContent = 'Carrega primeiro o vídeo no passo Carregar.'; $('an-ir').disabled = true; return; }
    $('an-ir').disabled = !!corrida;
    const dur = app.videoDuracao || 0;
    $('an-info').textContent = `Vídeo: ${v.nome}${dur ? ` (${min(dur)})` : ''}. Conta com cerca de ${min(ESTIMATIVA(dur || 180, $('an-isolar').checked))}. Na primeira vez, o browser descarrega cerca de 1,2 GB de modelos, que ficam guardados para as próximas.`;
  }
  ['an-vozes', 'an-idioma', 'an-isolar'].forEach(id => $(id).addEventListener('change', info));

  $('an-ir').addEventListener('click', async () => {
    $('an-erro').hidden = true; $('an-ir').disabled = true; $('an-parar').hidden = false; $('an-progresso').hidden = false; $('an-barra').style.width = '0';
    $('an-etapa').textContent = 'A ler o som do vídeo…'; $('an-descarga').textContent = $('an-aviso').textContent = '';
    const t0 = performance.now();
    try {
      const { lerSom, analisarSom } = await import('../analise/analisar.js'); // só quando é preciso (e o artefacto não o leva)
      som = som && som.nome === app.video.nome ? som : { nome: app.video.nome, ...(await lerSom(app.video.ficheiro)) };
      corrida = analisarSom(som, { vozes: +$('an-vozes').value, idioma: $('an-idioma').value, isolar: $('an-isolar').checked, nome: app.video.nome, modelos: app.fonteModelos }, m => {
        if (m.tipo === 'progresso') {
          $('an-barra').style.width = (100 * m.fracao).toFixed(1) + '%';
          const passou = (performance.now() - t0) / 1000, falta = m.fracao > 0.05 ? passou * (1 - m.fracao) / m.fracao : null;
          $('an-etapa').textContent = `${m.rotulo}…${falta ? ` Falta cerca de ${min(falta)}.` : ''}`;
        } else if (m.tipo === 'aviso') $('an-aviso').textContent = m.texto;
        else if (m.tipo === 'descarga' && m.total) {
          $('an-descarga').textContent = m.feito < m.total ? `A carregar os modelos: ${Math.round(m.feito / 1048576)} de ${Math.round(m.total / 1048576)} MB.` : '';
        }
      });
      const d = await corrida.promessa;
      const nome = app.video.nome.replace(/\.[^.]+$/, '') + '.dialogo.json';
      await guardarLocal(chaveAnalise(app.video.nome, d.origem.duracao), d);
      app.abrir(d, nome, { t: 0 });
      const lingua = { pt: 'português', en: 'inglês', es: 'espanhol', fr: 'francês' }[d.idioma] || d.idioma;
      app.mensagem(`Análise feita em ${min((performance.now() - t0) / 1000)}: ${d.frases.length} frases${lingua ? `, em ${lingua}${d.origem?.idioma_detetado ? ' (detetado)' : ''}` : ''}. Guarda o .json em Exportar`);
      app.irPasso('corrigir');
    } catch (e) {
      if (e && e.name === 'AbortError') $('an-etapa').textContent = 'Análise cancelada.';
      else { $('an-erro').textContent = `A análise parou: ${e.message || e}`; $('an-erro').hidden = false; $('an-etapa').textContent = ''; }
    } finally {
      corrida = null; $('an-parar').hidden = true; $('an-progresso').hidden = true; $('an-descarga').textContent = ''; info();
    }
  });
  $('an-parar').addEventListener('click', () => corrida && corrida.cancelar());

  app.ouvir((tipo, dado) => { if (tipo === 'passo' && dado === 'analisar') info(); });
  return { disponivel: CAPACIDADES.podeAnalisar };
}
