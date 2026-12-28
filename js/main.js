// Visualizador de Diálogo · estado da app e ligação entre os passos.
import { criarMotor } from './motor/motor.js';
import { resolver } from './ajustes.js';
import { lerDialogo, duracao } from './dados.js';
import { criarHistorico, guardarLocal } from './historico.js';
import { CAPACIDADES } from './capacidades.js';
import { iniciarCarregar } from './passos/carregar.js';
import { iniciarProva } from './passos/prova.js';
import { iniciarAjustar } from './passos/ajustar.js';
import { iniciarExportar } from './passos/exportar.js';
import { iniciarAnalisar } from './passos/analisar.js';

const $ = id => document.getElementById(id);
const PASSOS = ['carregar', 'analisar', 'corrigir', 'ajustar', 'exportar'];
const PROPORCOES = { '4:5': 0.8, '9:16': 9 / 16, '16:9': 16 / 9, '1:1': 1 };

const app = {
  dialogo: null, nomeJson: null, chave: null, hist: null,
  video: { nome: null, wh: null },
  passo: 'carregar', sel: null, ambito: 'cena',
  t: 0, aTocar: false, fontes: { dito: 'fontes/Dito-sub.woff2', serif: 'fontes/DitoSerif-sub.woff2' },
  ouvintes: new Set(),
};
const video = $('video'), caixa = $('palco-caixa'), tempo = $('tempo'), tempoTxt = $('tempo-txt'), btTocar = $('tocar');
let fraseAgora = null;
const motor = criarMotor($('palco'), { aoRender: (t) => {
  const id = motor.fraseEm(t);
  if (id !== fraseAgora) { fraseAgora = id; app.avisar('agora', id); }
} });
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
  motor.carregar(d);
  motor.definirCor(d.ajustes && d.ajustes.cor || { modo: 'voz' });
  motor.definirAjustes(f => resolver(d.ajustes, f));
  aplicarProporcao();
  tempo.max = app.duracao().toFixed(2);
  $('palco-vazio').hidden = true; btTocar.disabled = false; tempo.disabled = false;
  $('desfazer').disabled = !app.hist.podeDesfazer; $('refazer').disabled = !app.hist.podeRefazer;
  motor.render(app.t);
  app.avisar('dialogo', d);
  guardarDepois();
}
app.abrir = (d, nome, opcoes = {}) => {
  app.dialogo = d; app.nomeJson = nome; app.chave = `${nome}|${duracao(d).toFixed(2)}`;
  app.hist = criarHistorico(d); app.sel = null; app.t = opcoes.t || 0;
  aplicar(); atualizarPassos();
};
app.alterar = (novo, mensagem) => {
  app.dialogo = app.hist.fazer(novo, mensagem); aplicar(); app.mensagem(mensagem);
};
app.preverAjustes = ajustes => { motor.definirAjustes(f => resolver(ajustes, f)); motor.render(app.t); };
app.preverCor = cor => { motor.definirCor(cor); motor.render(app.t); };
function desfazer() { const r = app.hist && app.hist.desfazer(); if (!r) return; app.dialogo = r.estado; aplicar(); app.mensagem(`Desfeito: ${r.mensagem || 'última alteração'}.`); }
function refazer() { const r = app.hist && app.hist.refazer(); if (!r) return; app.dialogo = r.estado; aplicar(); app.mensagem(`Refeito: ${r.mensagem || 'alteração'}.`); }
$('desfazer').addEventListener('click', desfazer); $('refazer').addEventListener('click', refazer);

let tGuardar = 0;
function guardarDepois() {
  clearTimeout(tGuardar);
  tGuardar = setTimeout(() => { if (app.dialogo && app.hist.podeDesfazer) { guardarLocal(app.chave, app.dialogo); guardarLocal('ultima', { nome: app.nomeJson, chave: app.chave }); } }, 800);
}

// ---------- vídeo, proporção e tempo ----------
app.duracao = () => Math.max(app.dialogo ? motor.duracao() : 1, video.duration || 0);
app.temVideo = () => !!video.currentSrc;
app.carregarVideo = (ficheiro) => new Promise((res, rej) => {
  if (video.src) URL.revokeObjectURL(video.src);
  video.src = URL.createObjectURL(ficheiro); app.video.nome = ficheiro.name; app.video.ficheiro = ficheiro;
  video.onloadedmetadata = () => {
    app.video.wh = video.videoWidth && video.videoHeight ? [video.videoWidth, video.videoHeight] : null;
    btVideo.disabled = false; app.mostrarVideo(true); app.videoDuracao = video.duration || 0;
    atualizarPassos();
    if (app.dialogo) aplicarProporcao(); tempo.max = app.duracao().toFixed(2); res(app.video);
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
  app.t = Math.max(0, Math.min(app.duracao(), t));
  if (app.temVideo()) { try { video.currentTime = app.t; } catch { /* ainda a carregar */ } }
  if (assentar) { motor.reiniciar(); for (let x = Math.max(0, app.t - 0.8); x < app.t; x += 0.04) motor.render(x); }
  motor.render(app.t); mostrarTempo();
};
app.tocar = (sim = !app.aTocar) => {
  app.aTocar = sim;
  btTocar.querySelector('use').setAttribute('href', sim ? '#i-pausa' : '#i-tocar');
  btTocar.setAttribute('aria-label', sim ? 'Pausar' : 'Tocar');
  if (app.temVideo()) { if (sim) video.play().catch(() => app.tocar(false)); else video.pause(); }
  ultimo = null;
};
btTocar.addEventListener('click', () => app.tocar());
tempo.addEventListener('input', () => app.irPara(+tempo.value));
video.addEventListener('ended', () => app.tocar(false));
const btVideo = $('mostrar-video');
app.mostrarVideo = (sim = btVideo.getAttribute('aria-checked') !== 'true') => { btVideo.setAttribute('aria-checked', String(sim)); caixa.classList.toggle('sem-video', !sim); };
btVideo.addEventListener('click', () => app.mostrarVideo());
// o sistema pede menos movimento: a pré-visualização acalma, mas pode ligar-se para ver o que vai ser exportado
const btMov = $('com-movimento'), sistemaReduz = matchMedia('(prefers-reduced-motion: reduce)');
function movimentoDoSistema() { btMov.hidden = !sistemaReduz.matches; app.comMovimento(btMov.getAttribute('aria-checked') === 'true'); }
app.comMovimento = (sim) => {
  btMov.setAttribute('aria-checked', String(sim)); motor.definirMovimentoReduzido(sistemaReduz.matches && !sim);
  if (app.dialogo) app.irPara(app.t, true);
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
function mostrarTempo() { tempo.value = app.t; tempoTxt.textContent = app.t.toFixed(1).replace('.', ',') + ' s'; }

let ultimo = null;
app.ocupado = false; // durante a exportação o motor é usado por ela
function ciclo(ts) {
  if (app.dialogo && !app.ocupado) {
    if (app.temVideo() && app.aTocar) app.t = video.currentTime;
    else if (app.aTocar) { if (ultimo != null) { app.t += Math.min(0.1, (ts - ultimo) / 1000); if (app.t > app.duracao()) { app.t = app.duracao(); app.tocar(false); } } ultimo = ts; }
    if (app.aTocar && app.repetir && app.t >= app.repetir.fim) { app.irPara(app.repetir.ini, true); if (app.temVideo()) video.play().catch(() => {}); }
    if (app.aTocar) { motor.render(app.t); mostrarTempo(); }
  }
  requestAnimationFrame(ciclo);
}

// ---------- passos ----------
function atualizarPassos() {
  for (const a of document.querySelectorAll('.passos a')) {
    const p = a.dataset.passo;
    if (p === 'analisar') a.hidden = !CAPACIDADES.podeAnalisar;
    const bloqueado = p === 'analisar' ? !app.video.nome : p !== 'carregar' && !app.dialogo;
    a.setAttribute('aria-disabled', String(bloqueado)); a.tabIndex = bloqueado ? -1 : 0;
    if (p === app.passo) a.setAttribute('aria-current', 'step'); else a.removeAttribute('aria-current');
  }
}
function mostrarPasso() {
  let p = location.hash.slice(1);
  const pode = p === 'carregar' || (p === 'analisar' ? CAPACIDADES.podeAnalisar && !!app.video.nome : !!app.dialogo);
  if (!PASSOS.includes(p) || !pode) p = app.dialogo ? 'corrigir' : 'carregar';
  app.passo = p; $('app').dataset.passo = p;
  $('ecra-carregar').hidden = p !== 'carregar';
  $('ecra-analisar').hidden = p !== 'analisar';
  $('ecra-prova').hidden = !(p === 'corrigir' || p === 'ajustar');
  $('ecra-exportar').hidden = p !== 'exportar';
  $('painel-ajustar').hidden = p !== 'ajustar';
  $('painel-texto').hidden = p === 'ajustar';
  $('painel-dica').textContent = {
    corrigir: 'Clica numa frase para a corrigir. Clica numa palavra da frase escolhida para a reescrever.',
    exportar: 'Exporta-se o que vês aqui, no tamanho que escolheres.',
    analisar: 'Durante a análise podes ver o vídeo aqui. O texto aparece quando acabar.',
  }[p] || '';
  if (p !== 'ajustar') { if (app.repetir && app.aTocar) app.tocar(false); app.repetir = null; $('palco-rotulo').hidden = true; }
  app.mensagem('');
  atualizarPassos(); app.avisar('passo', p);
  // o palco muda de tamanho entre passos: voltar a desenhar a frase do tempo atual, já entrada
  if (app.dialogo) requestAnimationFrame(() => app.irPara(app.t, true));
}
app.irPasso = p => { if (location.hash === '#' + p) mostrarPasso(); else location.hash = p; };
addEventListener('hashchange', mostrarPasso);

// ---------- teclado ----------
// a escrever = num campo de texto (num slider ou numa caixa, Ctrl+Z continua a ser o da app)
const aEscrever = el => el && (el.isContentEditable || /^(TEXTAREA|SELECT)$/.test(el.tagName) || (el.tagName === 'INPUT' && !/^(range|checkbox|radio|button|color)$/.test(el.type)));
addEventListener('keydown', e => {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !aEscrever(document.activeElement)) { e.preventDefault(); e.shiftKey ? refazer() : desfazer(); return; }
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y' && !aEscrever(document.activeElement)) { e.preventDefault(); refazer(); return; }
  if (e.key.toLowerCase() === 'v' && !e.ctrlKey && !e.metaKey && !aEscrever(document.activeElement)) { app.mostrarVideo(); return; }
  if (e.key === ' ' && app.dialogo && !aEscrever(document.activeElement) && !(document.activeElement && document.activeElement.tagName === 'BUTTON')) { e.preventDefault(); app.tocar(); }
});

// ---------- arranque ----------
app.lerExemplo = async () => {
  const r = await fetch('exemplos/hereditary.dialogo.json');
  return lerDialogo(await r.text());
};
// testes: ?modelos=local:/caminho/ usa modelos servidos pelo próprio sítio em vez do Hugging Face
app.fonteModelos = new URLSearchParams(location.search).get('modelos') || null;
iniciarCarregar(app); iniciarProva(app); iniciarAjustar(app); iniciarExportar(app); iniciarAnalisar(app);
await Promise.all([document.fonts.load('100px "Dito"', 'ABÇÃ'), document.fonts.load('100px "Dito Serif"', 'ABÇÃ')]).catch(() => {});
motor.medirBase();
movimentoDoSistema();
mostrarPasso();
requestAnimationFrame(ciclo);
window.__app = app; // para os testes
