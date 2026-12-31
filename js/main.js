// Visualizador de Diálogo · estado da app e ligação entre os passos.
import { criarMotor } from './motor/motor.js';
import { resolver } from './ajustes.js';
import { FICHEIROS, fontesDaCena, pedirFontes } from './fontes.js';
import { lerDialogo, duracao, normalizar } from './dados.js';
import { criarHistorico, guardarLocal } from './historico.js';
import { CAPACIDADES } from './capacidades.js';
import { iniciarCarregar } from './passos/carregar.js';
import { iniciarProva } from './passos/prova.js';
import { iniciarAjustar } from './passos/ajustar.js';
import { iniciarExportar } from './passos/exportar.js';
import { iniciarAnalisar } from './passos/analisar.js';
import { iniciarMicrofone } from './passos/microfone.js';
import { iniciarLinha } from './linha.js';
import { iniciarLeitura } from './leitura.js';
import { iniciarLegenda } from './legenda.js';
import { lerOnda, forcaPeloSom } from './som.js';
import { criarOlheiro, escolherTinta, fundoNasCaixas, instantes, lumHex } from './tinta.js';

const $ = id => document.getElementById(id);
const PASSOS = ['carregar', 'microfone', 'analisar', 'corrigir', 'ajustar', 'exportar'];
const PROPORCOES = { '4:5': 0.8, '9:16': 9 / 16, '16:9': 16 / 9, '1:1': 1 };

const app = {
  dialogo: null, nomeJson: null, chave: null, hist: null,
  video: { nome: null, wh: null },
  passo: 'carregar', sel: null, ambito: 'cena',
  t: 0, aTocar: false, fontes: { ...FICHEIROS, interface: 'fontes/atkinson.woff2' },
  ouvintes: new Set(), montra: null, onda: null, velocidade: 1,
};
const video = $('video'), caixa = $('palco-caixa'), tempo = $('tempo'), tempoTxt = $('tempo-txt'), btTocar = $('tocar');
let fraseAgora = null;
// com o vídeo escondido a letra está sobre o palco escuro; ao exportar conta sempre o vídeo
app.tintaDe = ({ p, caixas, clara, escura }) => {
  if (!app.video.wh || (!app.ocupado && caixa.classList.contains('sem-video'))) return null;
  const vistas = olheiro.ver(chavesDe(p)); if (!vistas) return null;
  return escolherTinta(caixas.map(c => vistas.flatMap(v => fundoNasCaixas(v, [c], app.ar)[0])), lumHex(clara), lumHex(escura));
};
const motor = criarMotor($('palco'), { aoRender: (t) => {
  const id = motor.fraseEm(t);
  if (id !== fraseAgora) { fraseAgora = id; app.avisar('agora', id); }
  if (app.verLeitura) app.verLeitura(t); if (app.verLegenda) app.verLegenda(t);
}, tintaDe: x => app.tintaDe(x) });
// ---------- a tinta (clara ou escura) pela imagem que está por trás ----------
const olheiro = criarOlheiro(k => { if (app.ocupado) return; const p = motor.frases.find(f => app.t >= f.show && app.t < f.until); if (p && chavesDe(p).includes(k)) motor.repintar(); });
const chavesDe = p => instantes(p.show, Math.min(p.fadeAt, p.until), app.videoDuracao);
const tintaAuto = () => { const c = app.dialogo && app.dialogo.ajustes && app.dialogo.ajustes.cor || {}; return !!app.dialogo && !!app.video.wh && c.modo !== 'unica' && (c.tinta || 'auto') === 'auto'; };
// vê primeiro o que está para vir a partir do tempo atual; com um intervalo, só o que ele apanha
app.verFundo = (de = 0, ate = Infinity) => {
  if (!tintaAuto()) return Promise.resolve();
  const fs = motor.frases.filter(p => p.until > de && p.show < ate), i = Math.max(0, fs.findIndex(p => p.until > app.t));
  return olheiro.pedir([...fs.slice(i), ...fs.slice(0, i)].flatMap(chavesDe));
};
app.fundoPorVer = () => olheiro.porVer;
app.motor = motor;

// ---------- avisos entre módulos ----------
app.ouvir = fn => app.ouvintes.add(fn);
app.avisar = (tipo, dado) => { for (const fn of app.ouvintes) fn(tipo, dado); };
// aviso curto do que acabou de acontecer: flutua por cima do texto e some sozinho
let tMensagem = 0;
app.mensagem = txt => {
  txt = txt || ''; clearTimeout(tMensagem);
  $('mensagem').textContent = txt.charAt(0).toUpperCase() + txt.slice(1) + (txt && !/[.!?]$/.test(txt) ? '.' : '');
  if (txt) tMensagem = setTimeout(() => { $('mensagem').textContent = ''; }, 5000);
};

// ---------- o diálogo ----------
function aplicar() {
  const d = app.dialogo;
  app.montra = null;
  motor.carregar(d);
  motor.definirCor(d.ajustes && d.ajustes.cor || { modo: 'voz' });
  motor.definirAjustes(f => resolver(d.ajustes, f));
  aplicarProporcao();
  tempo.max = app.duracao().toFixed(2);
  $('palco-vazio').hidden = true; btTocar.disabled = false; tempo.disabled = false;
  $('desfazer').disabled = !app.hist.podeDesfazer; $('refazer').disabled = !app.hist.podeRefazer;
  motor.render(app.t); app.verFundo();
  app.avisar('dialogo', d);
  guardarDepois(); esperarFontes(d);
}
// uma fonte acabada de escolher ainda vem a caminho: quando chega, as letras voltam a medir-se
function esperarFontes(d) {
  const p = pedirFontes(fontesDaCena(d)); if (!p) return;
  const refazer = () => { if (app.dialogo !== d) return; if (app.ocupado) depois.push(refazer); else aplicar(); };
  p.then(refazer, () => app.mensagem('Não consegui descarregar a fonte. Vê a ligação à internet e escolhe-a outra vez.'));
}
// `chave` é onde se guardam as correções. Fica a mesma do princípio ao fim da sessão, e ao retomá-la,
// para uma correção que muda a duração não ir parar a outro sítio.
app.abrir = (d, nome, opcoes = {}) => {
  if (app.ocupado) { depois.push(() => app.abrir(d, nome, opcoes)); return; }
  guardarJa(); // a última correção da cena anterior
  normalizar(d); // 28 dez: a análise do browser e as sessões dela vinham sem id nas frases; apagar e corrigir iam todos parar à 1.ª frase
  app.dialogo = d; app.nomeJson = nome; app.chave = opcoes.chave || `${nome}|${duracao(d).toFixed(2)}`;
  app.hist = criarHistorico(d); app.sel = null; app.t = opcoes.t || 0;
  $('app').classList.remove('em-montra'); app.tocar(false); app.repetir = null;
  aplicar(); atualizarPassos(); app.avisar('aberto', d); medirPeloSom();
  // a pré-visualização abre com a primeira frase já desenhada; ao tocar, começa do princípio
  if (!opcoes.t && d.frases[0]) { app.irPara(d.frases[0].fim, true); app.previa = app.t; }
};
// As legendas só trazem texto e tempos. Com o som do vídeo, a força e o tempo de cada palavra medem-se no volume.
function medirPeloSom() {
  if (app.ocupado) { depois.push(medirPeloSom); return; }
  const d = app.dialogo; if (!d || !app.onda || !d.origem || d.origem.analise !== 'legendas') return;
  const novo = forcaPeloSom(d, app.onda); if (!novo) return;
  if (app.hist.podeDesfazer) app.alterar(novo, 'força das palavras medida no som do vídeo');
  else { app.dialogo = novo; app.hist.limpar(novo); aplicar(); app.mensagem('Força das palavras medida no som do vídeo.'); }
  app.avisar('medido');
}
// a montra: no primeiro ecrã, a cena de exemplo toca em ciclo no palco para se ver o que a app faz
app.mostrarMontra = d => {
  if (app.dialogo || app.video.nome) return;
  app.montra = d; motor.carregar(d); $('app').classList.add('em-montra'); caixa.style.setProperty('--ar', '0.8');
  btTocar.disabled = false; tempo.disabled = false; tempo.max = motor.duracao().toFixed(2);
  if (sistemaReduz.matches) { const f = d.frases[2]; app.irPara(f.fim, true); } else { app.irPara(0); app.tocar(true); }
};
app.alterar = (novo, mensagem) => {
  if (app.ocupado) { depois.push(() => app.alterar(novo, mensagem)); return; }
  app.dialogo = app.hist.fazer(novo, mensagem); aplicar(); app.mensagem(mensagem);
};
app.preverAjustes = ajustes => { if (app.ocupado) return; motor.definirAjustes(f => resolver(ajustes, f)); motor.render(app.t); };
app.preverCor = cor => { if (app.ocupado) return; motor.definirCor(cor); motor.render(app.t); };
function desfazer() { const r = !app.ocupado && app.hist && app.hist.desfazer(); if (!r) return; app.dialogo = r.estado; aplicar(); app.mensagem(`Desfeito: ${r.mensagem || 'última alteração'}.`); }
function refazer() { const r = !app.ocupado && app.hist && app.hist.refazer(); if (!r) return; app.dialogo = r.estado; aplicar(); app.mensagem(`Refeito: ${r.mensagem || 'alteração'}.`); }
$('desfazer').addEventListener('click', desfazer); $('refazer').addEventListener('click', refazer);

// Durante a exportação o motor é dela: o resto da app fica à espera, e o que chegar entretanto faz-se no fim.
const depois = [];
app.ocupar = sim => {
  app.ocupado = sim; $('app').classList.toggle('a-exportar', sim);
  for (const e of document.querySelectorAll('#ecra-carregar,#ecra-analisar,#ecra-prova,#ecra-ajustar,#painel-ajustar,#exp-opcoes,.transporte,.historico,#linha')) e.inert = sim;
  mostrarFlutuante();
  if (!sim) while (depois.length && !app.ocupado) depois.shift()();
};
const mostrarFlutuante = () => { $('exp-flutuante').hidden = !app.ocupado || app.passo === 'exportar'; };

let tGuardar = 0;
let porGuardar = false;
const guardarJa = () => { clearTimeout(tGuardar); if (porGuardar && app.dialogo) { porGuardar = false; guardarLocal(app.chave, app.dialogo); } };
function guardarDepois() {
  clearTimeout(tGuardar); porGuardar = app.hist.podeDesfazer || app.hist.podeRefazer; // desfazer tudo também se guarda
  tGuardar = setTimeout(guardarJa, 800);
}
addEventListener('visibilitychange', () => { if (document.hidden) guardarJa(); }); // fechar o separador logo a seguir não perde a última correção

// ---------- vídeo, proporção e tempo ----------
app.duracao = () => Math.max(app.dialogo || app.montra ? motor.duracao() : 1, video.duration || 0);
app.temVideo = () => !!video.currentSrc;
const abre = url => new Promise(res => { const v = document.createElement('video'); v.preload = 'metadata'; v.onloadedmetadata = () => res(true); v.onerror = () => res(false); v.src = url; });
let pedido = 0;
app.carregarVideo = async (ficheiro) => {
  // experimenta-se à parte: se não abrir, fica o vídeo que já lá estava
  const meu = ++pedido, url = URL.createObjectURL(ficheiro), ok = await abre(url);
  if (!ok || meu !== pedido) { URL.revokeObjectURL(url); if (ok) return app.video; throw new Error('Este browser não consegue abrir este vídeo. Experimenta um .mp4 (H.264).'); }
  return trocarVideo(ficheiro, url);
};
const trocarVideo = (ficheiro, url) => new Promise((res, rej) => {
  if (video.src) URL.revokeObjectURL(video.src);
  video.src = url; app.video.nome = ficheiro.name; app.video.ficheiro = ficheiro;
  video.onloadedmetadata = () => {
    app.video.wh = video.videoWidth && video.videoHeight ? [video.videoWidth, video.videoHeight] : null;
    app.videoDuracao = video.duration || 0; olheiro.usar(app.video.wh ? ficheiro : null);
    if (app.montra) { app.tocar(false); app.montra = null; $('app').classList.remove('em-montra'); motor.carregar({ frases: [] }); app.t = 0; app.avisar('montra'); }
    btVideo.disabled = !app.video.wh; btTocar.disabled = false; tempo.disabled = false; app.mostrarVideo(true); video.playbackRate = app.velocidade;
    caixa.style.setProperty('--ar', String(app.video.wh ? app.video.wh[0] / app.video.wh[1] : 0.8)); mostrarTempo();
    app.onda = null; app.avisar('onda'); lerOnda(ficheiro).then(o => { if (app.video.ficheiro === ficheiro) { app.onda = o; app.avisar('onda'); medirPeloSom(); } }).catch(() => {});
    atualizarPassos();
    if (app.dialogo) { aplicarProporcao(); app.verFundo(); } tempo.max = app.duracao().toFixed(2); res(app.video);
  };
  video.onerror = () => rej(new Error('Este browser não consegue abrir este vídeo. Experimenta um .mp4 (H.264).'));
});
function aplicarProporcao() {
  const p = app.dialogo && app.dialogo.ajustes && app.dialogo.ajustes.proporcao || 'video';
  const ar = PROPORCOES[p] || (app.video.wh ? app.video.wh[0] / app.video.wh[1] : 0.8);
  caixa.style.setProperty('--ar', String(ar)); app.ar = ar;
  app.irPara(app.t, true);
}
app.aplicarProporcao = aplicarProporcao;
// assentar: desenha também os 0,8 s anteriores, para a frase aparecer já entrada e não a meio da transição
app.irPara = (t, assentar = false) => {
  if (app.ocupado) return;
  app.t = Math.max(0, Math.min(app.duracao(), t));
  if (app.temVideo()) { try { video.currentTime = app.t; } catch { /* ainda a carregar */ } }
  if (assentar) { motor.reiniciar(); for (let x = Math.max(0, app.t - 0.8); x < app.t; x += 0.04) motor.render(x); }
  motor.render(app.t); mostrarTempo();
};
app.tocar = (sim = !app.aTocar) => {
  if (sim && app.emCartaz) { app.mensagem('O cartaz é uma imagem parada. Para tocar a cena, escolhe outra saída.'); return; }
  if (app.ocupado) return;
  if (sim && app.previa != null && app.previa === app.t) app.irPara(0);
  if (sim) app.previa = null;
  app.aTocar = sim;
  btTocar.querySelector('use').setAttribute('href', sim ? '#i-pausa' : '#i-tocar');
  btTocar.setAttribute('aria-label', sim ? 'Pausar' : 'Tocar');
  if (sim && app.t >= app.duracao() - 0.05) app.irPara(0); // no fim, tocar recomeça
  if (sim && !app.repetir && app.parar != null && app.t >= app.parar) app.parar = null;
  if (!sim) app.parar = null;
  if (videoServe()) { if (sim) video.play().catch(() => app.tocar(false)); else video.pause(); } else if (app.temVideo()) video.pause();
  ultimo = null;
};
// o vídeo só marca o tempo enquanto dura; se o texto for mais comprido, segue-se com o relógio
const videoServe = () => app.temVideo() && app.t < (video.duration || 0) - 0.03;
// ouvir só um troço (a frase) e parar no fim dele
app.tocarTroco = (a, b) => { app.repetir = null; app.irPara(Math.max(0, a), true); app.parar = null; app.tocar(true); app.parar = b; };
btTocar.addEventListener('click', () => { app.parar = null; app.tocar(); });
// parado, um salto para outra frase desenha-a já entrada: sem isto, a anterior ficava por cima a meio da saída
app.arrastar = t => app.irPara(t, Math.abs(t - app.t) > 0.3 || motor.fraseEm(t) !== motor.fraseEm(app.t));
tempo.addEventListener('input', () => app.arrastar(+tempo.value));
video.addEventListener('ended', () => { if (!app.aTocar) return; /* 28 dez: saltar para além do fim de um vídeo mais curto também dispara 'ended' e puxava o tempo para trás */ if (app.t < app.duracao() - 0.1) { app.t = video.duration; ultimo = null; } else app.tocar(false); });
const VELOCIDADES = [1, 0.75, 0.5, 1.5];
$('velocidade').addEventListener('click', () => {
  app.velocidade = VELOCIDADES[(VELOCIDADES.indexOf(app.velocidade) + 1) % VELOCIDADES.length]; video.playbackRate = app.velocidade;
  const x = String(app.velocidade).replace('.', ',') + '×'; $('velocidade').textContent = x; $('velocidade').setAttribute('aria-label', 'Velocidade: ' + x);
});
const btEcra = $('ecra-inteiro'); btEcra.hidden = !document.fullscreenEnabled;
app.ecraInteiro = () => { if (document.fullscreenElement) document.exitFullscreen(); else caixa.requestFullscreen().catch(() => app.mensagem('O browser não deixou abrir o ecrã inteiro.')); };
btEcra.addEventListener('click', app.ecraInteiro);
const noMicrofone = () => $('app').classList.contains('em-microfone'); // o palco é do microfone: o transporte da cena espera
caixa.addEventListener('click', () => { if (!btTocar.disabled && !noMicrofone()) app.tocar(); });
new ResizeObserver(() => { if ((app.dialogo || app.montra) && !app.ocupado && !app.aTocar) motor.render(app.t); if (app.verLegenda) app.verLegenda(app.t); }).observe(caixa);
const btVideo = $('mostrar-video');
app.mostrarVideo = (sim = btVideo.getAttribute('aria-checked') !== 'true') => { btVideo.setAttribute('aria-checked', String(sim)); caixa.classList.toggle('sem-video', !sim); if (!app.ocupado) motor.repintar(); };
btVideo.addEventListener('click', () => app.mostrarVideo());
// o sistema pede menos movimento: a pré-visualização acalma, mas pode ligar-se para ver o que vai ser exportado
const btMov = $('com-movimento'), sistemaReduz = matchMedia('(prefers-reduced-motion: reduce)');
function movimentoDoSistema() { btMov.hidden = !sistemaReduz.matches; app.comMovimento(btMov.getAttribute('aria-checked') === 'true'); }
app.comMovimento = (sim) => {
  btMov.setAttribute('aria-checked', String(sim)); motor.definirMovimentoReduzido(sistemaReduz.matches && !sim);
  if (app.dialogo || app.montra) app.irPara(app.t, true);
};
btMov.addEventListener('click', () => app.comMovimento(btMov.getAttribute('aria-checked') !== 'true'));
sistemaReduz.addEventListener('change', movimentoDoSistema);
// repetir uma frase em ciclo (Ajustar): ao mexer num slider vê-se o efeito na frase em causa
app.repetir = null;
app.repetirFrase = (f) => {
  if (!f) { app.repetir = null; return; }
  const novo = !app.repetir || app.repetir.id !== f.id;
  app.repetir = { id: f.id, ini: Math.max(0, f.inicio - 0.2), fim: f.fim + 0.4 }; // a frase some em fim+0,45 s nas pausas longas
  if (novo || !app.aTocar) { app.irPara(app.repetir.ini, true); app.tocar(true); }
};
const casa = t => t.toFixed(1).replace('.', ',');
function mostrarTempo() { tempo.value = app.t; tempoTxt.textContent = `${casa(app.t)} / ${casa(app.duracao())} s`; tempo.setAttribute('aria-valuetext', `${casa(app.t)} segundos`); }

let ultimo = null;
app.ocupado = false; // durante a exportação o motor é usado por ela
function ciclo(ts) {
  if ((app.dialogo || app.montra || app.temVideo()) && !app.ocupado) {
    if (app.aTocar && videoServe() && !video.ended) { if (!video.seeking) app.t = video.currentTime; ultimo = ts; }
    else if (app.aTocar) { if (ultimo != null) { app.t += Math.min(0.1, (ts - ultimo) / 1000) * app.velocidade; if (app.t > app.duracao()) { if (app.montra) app.irPara(0); else { app.t = app.duracao(); app.tocar(false); } } } ultimo = ts; }
    if (app.aTocar && app.parar != null && app.t >= app.parar) app.tocar(false);
    if (app.aTocar && app.repetir && app.t >= app.repetir.fim) { app.irPara(app.repetir.ini, true); if (videoServe()) video.play().catch(() => {}); }
    if (app.aTocar) { motor.render(app.t); mostrarTempo(); }
  }
  requestAnimationFrame(ciclo);
}

// ---------- passos ----------
function atualizarPassos() {
  for (const a of document.querySelectorAll('.passos a')) {
    const p = a.dataset.passo;
    if (p === 'analisar') a.hidden = !CAPACIDADES.podeAnalisar || app.passo === 'microfone';
    if (p === 'microfone') a.hidden = app.passo !== 'microfone'; // são dois caminhos: ou se analisa um vídeo, ou se fala
    const bloqueado = p === 'microfone' ? false : p === 'analisar' ? !app.video.nome : p !== 'carregar' && !app.dialogo;
    a.setAttribute('aria-disabled', String(bloqueado)); a.tabIndex = bloqueado ? -1 : 0;
    if (p === app.passo) { a.setAttribute('aria-current', 'step'); const n = a.parentElement; n.scrollLeft = a.offsetLeft - n.offsetLeft - 40; } else a.removeAttribute('aria-current');
  }
}
const estreito = matchMedia('(max-width:900px)');
function mostrarPasso() {
  let p = location.hash.slice(1);
  const pode = p === 'carregar' || (p === 'microfone' && app.podeMicrofone) || (p === 'analisar' ? CAPACIDADES.podeAnalisar && !!app.video.nome : !!app.dialogo);
  if (!PASSOS.includes(p) || !pode) p = app.dialogo ? 'corrigir' : 'carregar';
  const mudou = !!app.passo && app.passo !== p;
  if (app.passo !== p && p !== 'ajustar' && app.aTocar && app.dialogo && app.passo !== 'corrigir') app.tocar(false);
  app.passo = p; $('app').dataset.passo = p;
  $('ecra-carregar').hidden = p !== 'carregar';
  $('ecra-analisar').hidden = p !== 'analisar';
  $('ecra-microfone').hidden = p !== 'microfone';
  $('ecra-prova').hidden = !(p === 'corrigir' || (p === 'ajustar' && estreito.matches));
  $('ecra-ajustar').hidden = p !== 'ajustar' || estreito.matches;
  $('ecra-exportar').hidden = p !== 'exportar';
  $('painel-ajustar').hidden = p !== 'ajustar';
  $('painel-texto').hidden = p === 'ajustar';
  $('painel-dica').textContent = {
    carregar: app.montra ? 'Cena de exemplo, escrita à mão e sem som: três da manhã, dois irmãos. O laranja grita, o lilás desculpa-se.' : '',
    corrigir: 'Clica numa frase para a corrigir e numa palavra dela para a reescrever.',
    exportar: 'Na linha do tempo, arrasta as pegas para exportar só uma parte.',
    microfone: 'A letra aparece aqui enquanto falas. Com F, ocupa o ecrã todo.',
    analisar: 'Durante a análise podes ver o vídeo aqui. O texto aparece quando acabar.',
  }[p] || '';
  if (p !== 'ajustar') { if (app.repetir && app.aTocar) app.tocar(false); app.repetir = null; $('palco-rotulo').hidden = true; }
  app.mensagem(''); mostrarFlutuante();
  atualizarPassos(); app.avisar('passo', p);
  // o botão que trouxe aqui desapareceu com o ecrã dele: o teclado e o leitor de ecrã continuam no título do novo
  const ae = document.activeElement; if (mudou && (!ae || ae === document.body || !ae.checkVisibility())) { const h = [...document.querySelectorAll('h1')].find(x => x.checkVisibility()); if (h) { h.tabIndex = -1; h.focus({ preventScroll: true }); } }
  // o palco muda de tamanho entre passos: voltar a desenhar a frase do tempo atual, já entrada
  if (app.dialogo) requestAnimationFrame(() => app.irPara(app.t, true));
}
app.irPasso = p => { if (location.hash === '#' + p) mostrarPasso(); else location.hash = p; };
addEventListener('hashchange', mostrarPasso);
estreito.addEventListener('change', () => { if (app.passo === 'ajustar') mostrarPasso(); });

// ---------- teclado ----------
// a escrever = num campo de texto (num slider ou numa caixa, Ctrl+Z continua a ser o da app)
const aEscrever = el => el && (el.isContentEditable || /^(TEXTAREA|SELECT)$/.test(el.tagName) || (el.tagName === 'INPUT' && !/^(range|checkbox|radio|button|color)$/.test(el.type)));
addEventListener('keydown', e => {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !aEscrever(document.activeElement)) { e.preventDefault(); e.shiftKey ? refazer() : desfazer(); return; }
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y' && !aEscrever(document.activeElement)) { e.preventDefault(); refazer(); return; }
  if (e.key.toLowerCase() === 'v' && !e.ctrlKey && !e.metaKey && !aEscrever(document.activeElement)) { if (!btVideo.disabled) app.mostrarVideo(); return; }
  const ae = document.activeElement;
  if (app.ocupado) return;
  if (e.ctrlKey || e.metaKey || e.altKey || aEscrever(ae) || document.querySelector('dialog[open]')) return;
  if (e.key === ' ' && !noMicrofone() && !btTocar.disabled && !(ae && /^(BUTTON|SUMMARY)$/.test(ae.tagName)) && !(ae && ae.type === 'checkbox') && !(ae && ae.type === 'radio') && !(ae && ae.closest('.pal'))) { e.preventDefault(); app.parar = null; app.tocar(); return; }
  const k = e.key.toLowerCase();
  if (app.emCartaz && /^(l|arrowleft|arrowright)$/.test(k) && !(ae && ae.tagName === 'INPUT')) return; // o cartaz está à frente da cena
  if (k === '?') { e.preventDefault(); abrirAtalhos(); return; }
  if (k === 'l') { app.alternarLegenda(); return; }
  if (k === 'p') { app.alternarLeitura(); return; }
  if (k === 'f' && document.fullscreenEnabled) { app.ecraInteiro(); return; }
  if ((k === 'arrowleft' || k === 'arrowright') && !noMicrofone() && !btTocar.disabled && !(ae && ae.tagName === 'INPUT')) { e.preventDefault(); app.irPara(app.t + (k === 'arrowleft' ? -1 : 1) * (e.shiftKey ? 1 : 0.1), true); return; }
  if (app.dialogo) app.avisar('tecla', k);
});
const mac = /Mac|iPhone|iPad/.test(navigator.platform), CMD = mac ? '⌘' : 'Ctrl+';
$('desfazer').title = `Desfazer (${CMD}Z)`; $('refazer').title = `Refazer (${mac ? '⇧⌘Z' : 'Ctrl+Shift+Z'})`;
const ATALHOS = [['Espaço', 'Tocar ou pausar'], ['← →', 'Andar 0,1 s (com Shift, 1 s)'], ['↑ ↓', 'Frase anterior ou seguinte, na lista'], ['O', 'Ouvir a frase escolhida'], ['N', 'Próxima dúvida'], ['C', 'Está certo: tirar a dúvida da frase'], ['Enter', 'Reescrever a palavra'], ['V', 'Mostrar ou esconder o vídeo'], ['L', 'Comparar com uma legenda normal'], ['P', 'Porquê: o que a voz fez à letra'], ['F', 'Ecrã inteiro'], [CMD + 'Z', 'Desfazer'], ['?', 'Esta lista']];
$('lista-atalhos').append(...ATALHOS.flatMap(([t, d]) => { const dt = document.createElement('dt'), k = document.createElement('kbd'), dd = document.createElement('dd'); k.textContent = t; dt.append(k); dd.textContent = d; return [dt, dd]; }));
const abrirAtalhos = () => { if (!$('atalhos').open) $('atalhos').showModal(); };
$('ver-atalhos').addEventListener('click', abrirAtalhos);
$('atalhos').addEventListener('click', e => { if (e.target === $('atalhos')) $('atalhos').close(); });

// ---------- arranque ----------
app.lerExemplo = async () => {
  const r = await fetch('exemplos/pasteis.dialogo.json');
  return lerDialogo(await r.text());
};
// testes: ?modelos=local:/caminho/ usa modelos servidos pelo próprio sítio em vez do Hugging Face
app.fonteModelos = new URLSearchParams(location.search).get('modelos') || null;
iniciarCarregar(app); iniciarProva(app); iniciarAjustar(app); iniciarExportar(app); iniciarAnalisar(app); iniciarMicrofone(app); iniciarLinha(app); iniciarLeitura(app); iniciarLegenda(app);
await Promise.all([document.fonts.load('100px "Dito"', 'ABÇÃ'), document.fonts.load('100px "Dito Serif"', 'ABÇÃ')]).catch(() => {});
motor.medirBase();
movimentoDoSistema();
try { app.mostrarMontra(await app.lerExemplo()); } catch { $('palco-vazio').hidden = false; $('sem-video').hidden = true; } // sem a cena de exemplo, o palco diz o que vai aparecer
mostrarPasso();
requestAnimationFrame(ciclo);
window.__app = app; // para os testes
