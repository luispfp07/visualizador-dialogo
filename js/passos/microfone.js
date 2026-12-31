// Passo Microfone · o segundo modo de entrada: fala-se, a letra aparece no palco, e no fim a gravação (som e texto) abre-se como a cena de um vídeo.
import { CAPACIDADES } from '../capacidades.js';
import { guardarLocal, guardarSom } from '../historico.js';
import { duracao } from '../dados.js';
import { corRotulo } from './prova.js';

const $ = id => document.getElementById(id);
const seg = v => v.toFixed(1).replace('.', ',') + ' s';
const nomeAgora = () => { const d = new Date(), dois = v => String(v).padStart(2, '0'); return `Gravação ${d.getFullYear()}-${dois(d.getMonth() + 1)}-${dois(d.getDate())} ${dois(d.getHours())}h${dois(d.getMinutes())}m${dois(d.getSeconds())}`; };

export function iniciarMicrofone(app) {
  let g = null, m = null, ocupado = false, feito = false, linhas = new Map();
  const ha = CAPACIDADES.podeAnalisar && !!navigator.mediaDevices?.getUserMedia;
  $('mic-abrir').hidden = !ha; app.podeMicrofone = ha; app.aGravar = () => !!g?.aGravar;
  if (!ha) return;
  const opcoes = () => ({ idioma: $('mic-lingua').value, vozes: +$('mic-pessoas').value, emocao: $('mic-emocao').checked });
  const avisar = t => { $('mic-aviso').textContent = t; $('mic-aviso').hidden = !t; }, estado = t => { $('mic-estado').textContent = t; };
  // “Fala”, do sussurro ao grito, é o medidor: acende-se a palavra que corresponde ao volume
  const degraus = [...$('mic-fala').children];
  function nivel(v) { const n = v < 0.12 ? -1 : Math.min(degraus.length - 1, Math.floor((v - 0.12) / 0.88 * degraus.length)); degraus.forEach((e, i) => e.classList.toggle('aceso', i === n)); }
  const local = () => (app.fonteModelos || '').startsWith('local:') ? app.fonteModelos.slice(6) : null;

  function botao() {
    const aGravar = !!g?.aGravar, b = $('mic-falar');
    b.textContent = aGravar ? 'Parar' : !g?.pronto($('mic-lingua').value) ? 'Preparar o microfone' : feito ? 'Gravar outra vez' : 'Falar';
    b.disabled = ocupado; b.classList.toggle('principal', !feito || aGravar);
    $('mic-opcoes').disabled = aGravar || ocupado; $('mic-continuar').hidden = !feito || aGravar || ocupado; $('mic-fala').classList.toggle('a-ouvir', aGravar); if (!aGravar) nivel(0);
  }
  // com o microfone, o palco é dele; depois de gravar, volta a ser o da cena, já com a gravação aberta
  function palco(sim) { $('app').classList.toggle('em-microfone', sim); $('palco-mic').hidden = !sim; }

  /** O que se vai ouvindo, uma linha por frase, com a cor de quem fala. */
  function escrever(s) {
    const lista = $('mic-texto'), fundo = lista.scrollHeight - lista.scrollTop - lista.clientHeight < 40, vistas = new Set();
    for (const f of s.frases) {
      vistas.add(f.id); let li = linhas.get(f.id);
      if (!li) { li = document.createElement('li'); li.append(document.createElement('b'), document.createElement('span')); linhas.set(f.id, li); lista.append(li); }
      const t = f.palavras.map(w => w.texto).join(' '); if (li.lastChild.textContent !== t) li.lastChild.textContent = t;
      if (li.firstChild.textContent !== f.voz) { li.firstChild.textContent = f.voz; li.firstChild.style.color = corRotulo(f.voz); }
    }
    for (const [id, li] of linhas) if (!vistas.has(id)) { li.remove(); linhas.delete(id); }
    if (fundo) lista.scrollTop = lista.scrollHeight;
  }

  async function preparar() {
    if (!g) {
      m ??= await import('../microfone/gravador.js');
      g = new m.Gravador({ palco: $('palco-mic'), local: local(), aoEstado: estado, aoAviso: avisar, aoMudar: escrever, aoQuadro: (s, v) => nivel(v) });
      window.__gravador = g; // para os testes
    }
    await g.preparar(opcoes());
  }
  async function comecar() {
    app.tocar(false); feito = false; linhas.clear(); $('mic-texto').replaceChildren(); $('mic-atraso').textContent = '';
    palco(true); await preparar(); await g.comecar(opcoes()); // as vozes ou a emoção podem ter sido ligadas entretanto
    if (app.passo !== 'microfone') { await parar(); if (feito) app.mensagem('A gravação parou e já está aberta'); } // saiu-se do passo enquanto abria
  }
  async function parar() {
    ocupado = true; botao(); $('mic-saltar').hidden = true;
    const s = await g.parar(n => { estado(m.textoFaltam(n)); $('mic-saltar').hidden = false; }); $('mic-saltar').hidden = true;
    if (!s.frases.some(f => f.palavras?.length)) { g.limpar(); palco(app.passo === 'microfone'); estado('Não ouvi nenhuma frase. Confirma no browser que o microfone escolhido é o certo.'); return; }
    const { dialogo, som } = g.resultado(), nome = nomeAgora(), ficheiro = new File([som], nome + '.wav', { type: 'audio/wav' }), json = nome + '.dialogo.json', chave = `${json}|${duracao(dialogo).toFixed(2)}`;
    const guardado = await guardarLocal(chave, dialogo) && await guardarSom(chave, ficheiro);
    escrever(s); g.limpar(); await app.carregarVideo(ficheiro); app.abrir(dialogo, json, { chave }); palco(false); feito = true;
    const n = dialogo.frases.length, v = dialogo.vozes.length;
    estado(`${n} ${n === 1 ? 'frase' : 'frases'}, ${v} ${v === 1 ? 'voz' : 'vozes'}, ${seg(s.t)}. ${guardado ? 'A gravação ficou guardada neste browser.' : 'Este browser não a conseguiu guardar: exporta-a antes de fechar.'}`);
    $('mic-atraso').textContent = m.textoAtraso(dialogo.origem.medicoes);
  }
  async function fazer(f) { if (ocupado) return; ocupado = true; botao(); try { await f(); } catch (e) { avisar(e.message); if (!g?.aGravar) palco(app.passo === 'microfone' && !feito); } finally { ocupado = false; botao(); } }

  $('mic-abrir').addEventListener('click', () => app.irPasso('microfone'));
  $('mic-falar').addEventListener('click', () => fazer(async () => {
    if (g?.aGravar) return parar();
    if (g?.pronto($('mic-lingua').value)) return comecar();
    try { await preparar(); } catch (e) { throw new Error(`Não consegui preparar a transcrição: ${e.message}`); }
  }).then(() => { if (app.passo === 'microfone') (feito ? $('mic-continuar') : $('mic-falar')).focus({ preventScroll: true }); }));
  $('mic-saltar').addEventListener('click', () => { if (g?.sessao) g.sessao.saltar = true; $('mic-saltar').hidden = true; });
  $('mic-continuar').addEventListener('click', () => app.irPasso('corrigir'));
  for (const id of ['mic-lingua', 'mic-pessoas', 'mic-emocao']) $(id).addEventListener('change', botao);
  addEventListener('beforeunload', e => { if (g?.aGravar || (ocupado && g?.sessao)) e.preventDefault(); }); // a gravação ainda não está guardada

  app.ouvir((tipo, dado) => {
    if (tipo !== 'passo') return;
    if (dado === 'microfone') { if (!feito && !g?.aGravar && !ocupado) { app.tocar(false); palco(true); linhas.clear(); $('mic-texto').replaceChildren(); $('mic-atraso').textContent = ''; avisar(''); estado(''); g?.estado(); } botao(); return; }
    if (g?.aGravar) fazer(parar).then(() => { if (feito) app.mensagem('A gravação parou e já está aberta'); }); // sair do passo a meio: para-se e abre-se o que foi dito
    else if (!ocupado) { palco(false); if (dado === 'analisar') g?.largar(); feito = false; }
  });
  botao();
}
