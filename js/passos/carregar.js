// Passo 1 · Carregar: vídeo + ficheiro de diálogo (ou a cena de exemplo); oferece retomar uma sessão guardada.
import { lerDialogo, duracao, ErroDados } from '../dados.js';
import { lerLocal, apagarLocal } from '../historico.js';
import { CAPACIDADES } from '../capacidades.js';
import { chaveAnalise } from './analisar.js';

const $ = id => document.getElementById(id);
const minutos = ms => { const m = Math.round(ms / 60000); return m < 1 ? 'há menos de um minuto' : m < 60 ? `há ${m} min` : `há ${Math.round(m / 60)} h`; };

export function iniciarCarregar(app) {
  const lista = $('carregados'), erro = $('erro-carregar'), continuar = $('continuar'), zona = $('zona');
  let pendente = null; // {dialogo, nome, guardado}

  function mostrarErro(txt) { erro.textContent = txt; erro.hidden = !txt; }
  function mostrarCarregados() {
    lista.replaceChildren();
    const item = (rotulo, nome, extra) => { const li = document.createElement('li'); li.append(rotulo + ': '); const b = document.createElement('b'); b.textContent = nome; li.append(b, extra ? ' · ' + extra : ''); lista.append(li); };
    if (app.video.nome) item('Vídeo', app.video.nome, app.video.wh ? `${app.video.wh[0]}×${app.video.wh[1]}` : '');
    if (app.dialogo) item('Diálogo', app.nomeJson, `${app.dialogo.frases.length} frases · vozes ${[...new Set(app.dialogo.frases.map(f => f.voz))].sort().join(', ')}`);
    // só vídeo, onde a análise existe: continua-se para Analisar; com .json, para Corrigir
    const paraAnalise = !app.dialogo && !!app.video.nome && CAPACIDADES.podeAnalisar;
    continuar.textContent = paraAnalise ? 'Continuar para a análise' : 'Continuar para a correção';
    continuar.dataset.destino = paraAnalise ? 'analisar' : 'corrigir';
    continuar.disabled = !(app.dialogo || paraAnalise) || !!pendente; // com correções guardadas, primeiro escolhe-se o que fazer com elas
  }

  async function abrirJson(texto, nome) {
    mostrarErro('');
    let d;
    try { d = lerDialogo(texto); } catch (e) { mostrarErro(e instanceof ErroDados ? e.message : 'Não foi possível ler este ficheiro. Experimenta abri-lo de novo.'); return; }
    const chave = `${nome}|${duracao(d).toFixed(2)}`;
    const guardado = await lerLocal(chave);
    app.abrir(d, nome);
    if (guardado) {
      pendente = { guardado, chave };
      $('retomar-texto').textContent = `Tens correções deste ficheiro guardadas neste browser (${minutos(Date.now() - guardado.quando)}).`;
      $('retomar-sim').textContent = 'Retomar as correções'; $('retomar-nao').textContent = 'Abrir o ficheiro sem elas';
      $('retomar').hidden = false;
    } else { $('retomar').hidden = true; pendente = null; }
    mostrarCarregados();
  }
  async function abrirVideo(f) {
    mostrarErro('');
    try { await app.carregarVideo(f); } catch (e) { mostrarErro(e.message); }
    // uma análise deste vídeo já feita neste browser? oferece-a (a análise demora minutos)
    if (!app.dialogo && CAPACIDADES.podeAnalisar && app.videoDuracao) {
      const g = await lerLocal(chaveAnalise(f.name, app.videoDuracao));
      if (g) {
        pendente = { guardado: g, chave: chaveAnalise(f.name, app.videoDuracao), analise: true, nome: f.name.replace(/\.[^.]+$/, '') + '.dialogo.json' };
        $('retomar-texto').textContent = `Já analisaste este vídeo neste browser (${minutos(Date.now() - g.quando)}). Podes abrir essa análise em vez de a repetir.`;
        $('retomar-sim').textContent = 'Abrir a análise guardada'; $('retomar-nao').textContent = 'Analisar de novo';
        $('retomar').hidden = false;
      }
    }
    mostrarCarregados();
  }
  async function ficheiros(fs) {
    for (const f of fs) {
      if (/\.json$/i.test(f.name) || f.type === 'application/json') await abrirJson(await f.text(), f.name);
      else if (/^(video|audio)\//.test(f.type) || /\.(mp4|mov|webm|m4v|mp3|wav|m4a)$/i.test(f.name)) await abrirVideo(f);
      else mostrarErro(`“${f.name}” não é um vídeo nem um ficheiro de diálogo. Escolhe um vídeo (.mp4, .mov, .webm) ou o .json da análise.`);
    }
  }
  $('f-json').addEventListener('change', e => { ficheiros([...e.target.files]); e.target.value = ''; });
  $('f-video').addEventListener('change', e => { ficheiros([...e.target.files]); e.target.value = ''; });
  zona.addEventListener('dragover', e => { e.preventDefault(); zona.classList.add('por-cima'); });
  zona.addEventListener('dragleave', () => zona.classList.remove('por-cima'));
  zona.addEventListener('drop', e => { e.preventDefault(); zona.classList.remove('por-cima'); ficheiros([...e.dataTransfer.files]); });

  $('retomar-sim').addEventListener('click', () => {
    if (!pendente) return;
    app.abrir(pendente.guardado.dialogo, pendente.analise ? pendente.nome : app.nomeJson);
    $('retomar').hidden = true; app.mensagem('Sessão retomada.'); pendente = null; mostrarCarregados();
  });
  $('retomar-nao').addEventListener('click', () => { if (pendente && !pendente.analise) apagarLocal(pendente.chave); $('retomar').hidden = true; pendente = null; mostrarCarregados(); });
  // a cena de exemplo (texto de um filme) não vai para o repositório público: sem ela, o botão desaparece
  fetch('exemplos/hereditary.dialogo.json', { method: 'HEAD' }).then(r => { if (!r.ok) $('exemplo').hidden = true; }).catch(() => { $('exemplo').hidden = true; });
  $('exemplo').addEventListener('click', async () => {
    try { const d = await app.lerExemplo(); await abrirJson(JSON.stringify(d), 'hereditary.dialogo.json'); }
    catch { mostrarErro('Não foi possível abrir a cena de exemplo.'); }
  });
  continuar.addEventListener('click', () => app.irPasso(continuar.dataset.destino || 'corrigir'));
  mostrarCarregados();
}
