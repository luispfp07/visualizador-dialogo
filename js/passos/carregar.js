// Passo 1 · Carregar: vídeo + ficheiro de diálogo (ou a cena de exemplo); oferece retomar uma sessão guardada.
import { lerDialogo, duracao, ErroDados } from '../dados.js';
import { lerLocal, apagarLocal } from '../historico.js';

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
    continuar.disabled = !app.dialogo || !!pendente; // com correções guardadas, primeiro escolhe-se o que fazer com elas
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
      $('retomar').hidden = false;
    } else { $('retomar').hidden = true; pendente = null; }
    mostrarCarregados();
  }
  async function abrirVideo(f) {
    mostrarErro('');
    try { await app.carregarVideo(f); } catch (e) { mostrarErro(e.message); }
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
    app.abrir(pendente.guardado.dialogo, app.nomeJson);
    $('retomar').hidden = true; app.mensagem('Sessão retomada.'); pendente = null; mostrarCarregados();
  });
  $('retomar-nao').addEventListener('click', () => { if (pendente) apagarLocal(pendente.chave); $('retomar').hidden = true; pendente = null; mostrarCarregados(); });
  $('exemplo').addEventListener('click', async () => {
    try { const d = await app.lerExemplo(); await abrirJson(JSON.stringify(d), 'hereditary.dialogo.json'); }
    catch { mostrarErro('Não foi possível abrir a cena de exemplo.'); }
  });
  continuar.addEventListener('click', () => app.irPasso('corrigir'));
  mostrarCarregados();
}
