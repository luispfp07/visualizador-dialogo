// Passo 1 · Carregar: vídeo + ficheiro de diálogo (ou a cena de exemplo); oferece retomar uma sessão guardada.
import { lerDialogo, lerTexto, marca, duracao, ErroDados } from '../dados.js';
import { lerLocal, lerSessao, lerSom, listarLocal } from '../historico.js';
import { lerLegendas } from '../legendas.js';
import { CAPACIDADES } from '../capacidades.js';
import { chaveAnalise } from './analisar.js';

const $ = id => document.getElementById(id);
const minutos = ms => { const m = Math.round(ms / 60000); return m < 1 ? 'há menos de um minuto' : m < 60 ? `há ${m} min` : `há ${Math.round(m / 60)} h`; };

export function iniciarCarregar(app) {
  const lista = $('carregados'), erro = $('erro-carregar'), continuar = $('continuar'), zona = $('zona');
  let pendente = null; // {dialogo, nome, guardado}
  if (!CAPACIDADES.podeAnalisar) {
    $('lede').textContent = 'Junta o vídeo e as legendas: a força de cada palavra mede-se no som. Com um .dialogo.json da análise, vêm também a melodia e a emoção da voz.';
    $('nota-privada').textContent = 'O vídeo não sai deste computador.';
  }

  function mostrarErro(txt) { erro.textContent = txt; erro.hidden = !txt; }
  const nomeVoz = id => { const v = (app.dialogo.vozes || []).find(x => x && x.id === id); return v && v.nome ? `${id} (${v.nome})` : id; };
  // diz o que as legendas dão e o que falta para a letra seguir a voz
  function notaLegendas() {
    const o = app.dialogo && app.dialogo.origem || {}, n = $('nota-legendas'), leg = /^legendas/.test(o.analise || '');
    n.hidden = !leg; if (!leg) return;
    const emo = CAPACIDADES.podeAnalisar ? ' A emoção escolhe-se em Corrigir, ou vem com a análise do vídeo.' : ' A emoção escolhe-se em Corrigir.';
    n.textContent = (o.analise === 'legendas+som' ? 'A força e o tempo das palavras foram medidos no volume do vídeo.' + emo
      : app.video.nome ? (app.onda ? 'O som deste vídeo não chega para medir a força das palavras.' : 'A ler o som do vídeo. Se não tiver som, as palavras ficam todas com a mesma força.')
        : 'As legendas só trazem texto e tempos, por isso as palavras têm todas a mesma força. Junta o vídeo para a medir no som.')
      + (o.vozes_a_mais ? ` Há mais de 9 pessoas: ${o.vozes_a_mais} ficaram na voz I.` : '');
  }
  function mostrarCarregados() {
    lista.replaceChildren();
    const item = (rotulo, nome, extra) => { const li = document.createElement('li'); li.append(rotulo + ': '); const b = document.createElement('b'); b.textContent = nome; li.append(b, extra ? ' · ' + extra : ''); lista.append(li); };
    if (app.video.nome) item(app.video.wh ? 'Vídeo' : 'Som', app.video.nome, app.video.wh ? `${app.video.wh[0]}×${app.video.wh[1]}` : '');
    if (app.dialogo) item('Diálogo', app.nomeJson, `${app.dialogo.frases.length} frases · vozes ${[...new Set(app.dialogo.frases.map(f => f.voz))].sort().map(nomeVoz).join(', ')}`);
    notaLegendas();
    // só vídeo, onde a análise existe: continua-se para Analisar; com .json, para Corrigir
    const paraAnalise = !app.dialogo && !!app.video.nome && CAPACIDADES.podeAnalisar;
    continuar.textContent = paraAnalise ? 'Continuar para a análise' : 'Continuar para a correção';
    continuar.dataset.destino = paraAnalise ? 'analisar' : 'corrigir';
    $('acoes-carregar').hidden = !(app.dialogo || app.video.nome); $('sem-video').hidden = !!(app.dialogo || app.video.nome); if (app.dialogo) $('recentes').hidden = true; $('nota-privada').hidden = !!app.dialogo; if (app.passo === 'carregar' && !app.montra) $('painel-dica').textContent = '';
    continuar.disabled = !(app.dialogo || paraAnalise) || !!pendente; // com correções guardadas, primeiro escolhe-se o que fazer com elas
  }

  async function abrirJson(texto, nome) {
    mostrarErro('');
    let d;
    try { d = /\.(srt|vtt)$/i.test(nome) ? lerLegendas(texto, nome) : lerDialogo(texto); } catch (e) { mostrarErro(e instanceof ErroDados ? e.message : 'Não foi possível ler este ficheiro. Experimenta abri-lo de novo.'); return; }
    // a chave vem do conteúdo do ficheiro; as sessões antigas usavam a duração
    const base = `${nome}|${marca(texto)}`, guardado = await lerSessao(base) || await lerSessao(`${nome}|${duracao(d).toFixed(2)}`);
    // havendo correções, o ficheiro abre com outra chave: mexer nele nunca passa por cima delas
    app.abrir(d, nome, { chave: guardado ? `${base}#${Date.now()}` : base });
    if (guardado) {
      pendente = { guardado, chave: guardado.chave };
      $('retomar-texto').textContent = `Tens correções deste ficheiro guardadas neste browser (${minutos(Date.now() - guardado.quando)}).`;
      $('retomar-sim').textContent = 'Retomar as correções'; $('retomar-nao').textContent = 'Abrir o ficheiro sem elas';
      $('retomar').hidden = false;
    } else { $('retomar').hidden = true; pendente = null; }
    mostrarCarregados();
  }
  async function abrirVideo(f) {
    mostrarErro('');
    try { await app.carregarVideo(f); } catch (e) { mostrarErro(e.message); mostrarCarregados(); return; }
    // uma análise deste vídeo já feita neste browser? oferece-a (a análise demora minutos)
    if (!app.dialogo && CAPACIDADES.podeAnalisar && app.videoDuracao) {
      const g = await lerLocal(chaveAnalise(f.name, app.videoDuracao));
      const nomeAn = f.name.replace(/\.[^.]+$/, '') + '.dialogo.json', corr = g && await lerSessao(`${nomeAn}|${duracao(g.dialogo).toFixed(2)}`);
      if (corr) {
        pendente = { guardado: corr, chave: corr.chave, analise: true, nome: nomeAn };
        $('retomar-texto').textContent = `Já analisaste e corrigiste este vídeo neste browser (${minutos(Date.now() - corr.quando)}).`;
        $('retomar-sim').textContent = 'Retomar as correções'; $('retomar-nao').textContent = 'Analisar de novo';
        $('retomar').hidden = false;
      } else if (g) {
        pendente = { guardado: g, analise: true, nome: nomeAn };
        $('retomar-texto').textContent = `Já analisaste este vídeo neste browser (${minutos(Date.now() - g.quando)}). Podes abrir essa análise em vez de a repetir.`;
        $('retomar-sim').textContent = 'Abrir a análise guardada'; $('retomar-nao').textContent = 'Analisar de novo';
        $('retomar').hidden = false;
      }
    }
    mostrarCarregados();
  }
  // sessões guardadas: um clique e volta-se ao ponto em que se estava
  async function recentes() {
    const l = await listarLocal(4); $('recentes').hidden = !l.length || !!app.dialogo;
    $('lista-recentes').replaceChildren(...l.map(s => {
      const analise = s.chave.startsWith('analise|'), nome = analise ? s.chave.split('|').slice(1, -1).join('|') : s.chave.split('|').slice(0, -1).join('|');
      const li = document.createElement('li'), b = document.createElement('button'), n = document.createElement('b'), i = document.createElement('span');
      b.type = 'button'; n.textContent = nome.replace(/(\.corrigido)?\.dialogo\.json$/i, ''); i.textContent = `${analise ? 'análise, ' : ''}${s.dialogo.frases.length} frases, ${minutos(Date.now() - s.quando)}`; b.append(n, i);
      b.addEventListener('click', async () => { const som = await lerSom(s.chave); if (som) await app.carregarVideo(som).catch(() => {}); app.abrir(s.dialogo, analise ? nome.replace(/\.[^.]+$/, '') + '.dialogo.json' : nome, analise ? {} : { chave: s.chave }); mostrarCarregados(); app.irPasso('corrigir'); app.mensagem(app.video.nome || som ? 'Sessão retomada.' : 'Sessão retomada. Para ouvir a cena, volta a escolher o vídeo em Carregar.'); });
      li.append(b); return li;
    }));
  }
  async function ficheiros(fs) {
    const json = f => /\.(json|srt|vtt)$/i.test(f.name) || f.type === 'application/json';
    fs = [...fs].sort((a, b) => json(b) - json(a)); // primeiro o texto: com ele, o vídeo não precisa de análise
    for (const f of fs) {
      if (json(f)) await abrirJson(lerTexto(await f.arrayBuffer()), f.name);
      else if (/^(video|audio)\//.test(f.type) || /\.(mp4|mov|webm|m4v|mp3|wav|m4a)$/i.test(f.name)) await abrirVideo(f);
      else mostrarErro(`“${f.name}” não é um vídeo nem um ficheiro de diálogo. Escolhe um vídeo (.mp4, .mov, .webm), legendas (.srt, .vtt) ou o .json da análise.`);
    }
  }
  $('f-json').addEventListener('change', e => { ficheiros([...e.target.files]); e.target.value = ''; });
  $('f-video').addEventListener('change', e => { ficheiros([...e.target.files]); e.target.value = ''; });
  // largar ficheiros em qualquer sítio da página, em qualquer passo
  const temFicheiros = e => e.dataTransfer && [...e.dataTransfer.types].includes('Files'), largar = $('largar'); let dentro = 0;
  const mostrar = sim => { largar.hidden = !sim; zona.classList.toggle('por-cima', sim); if (!sim) dentro = 0; };
  addEventListener('dragenter', e => { if (temFicheiros(e)) { dentro++; mostrar(true); } });
  addEventListener('dragleave', e => { if (temFicheiros(e) && --dentro <= 0) mostrar(false); });
  addEventListener('dragover', e => { if (temFicheiros(e)) e.preventDefault(); });
  addEventListener('drop', async e => {
    if (!temFicheiros(e)) return; e.preventDefault(); mostrar(false); const fs = [...e.dataTransfer.files];
    if (app.ocupado) { app.mensagem('Espera pelo fim da exportação para abrir outro ficheiro.'); return; }
    if (app.passo !== 'carregar' && fs.some(f => !/^(video|audio)\//.test(f.type))) app.irPasso('carregar'); // abrir outro texto troca a cena: mostra-se o que aconteceu
    await ficheiros(fs); if (app.passo !== 'carregar' && !erro.hidden) app.mensagem(erro.textContent);
  });

  $('retomar-sim').addEventListener('click', () => {
    if (!pendente) return;
    app.abrir(pendente.guardado.dialogo, pendente.analise ? pendente.nome : app.nomeJson, { chave: pendente.chave });
    $('retomar').hidden = true; app.mensagem('Sessão retomada.'); pendente = null; mostrarCarregados();
  });
  $('retomar-nao').addEventListener('click', () => { $('retomar').hidden = true; pendente = null; mostrarCarregados(); });
  $('exemplo').addEventListener('click', async () => {
    try { const d = await app.lerExemplo(); await abrirJson(JSON.stringify(d), 'Três da manhã.dialogo.json'); if (!pendente) app.irPasso('corrigir'); }
    catch { mostrarErro('Não foi possível abrir a cena de exemplo.'); }
  });
  continuar.addEventListener('click', () => app.irPasso(continuar.dataset.destino || 'corrigir'));
  app.ouvir((tipo, dado) => { if (tipo === 'medido' || tipo === 'onda') notaLegendas(); if (tipo === 'passo' && dado === 'carregar') { mostrarCarregados(); recentes(); } });
  mostrarCarregados();
}
