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
app.mensagem = txt => { txt = txt || ''; $('mensagem').textContent = txt.charAt(0).toUpperCase() + txt.slice(1) + (txt && !/[.!?]$/.test(txt) ? '.' : ''); };

// ---------- o diálogo ----------
function aplicar() {
  const d = app.dialogo;
  motor.carregar(d);
  motor.definirCor(d.ajustes && d.ajustes.cor || { modo: 'voz' });
  motor.definirAjustes(f => resolver(d.ajustes, f));
  aplicarProporcao();
  tempo.max = app.duracao().toFixed(2);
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
  video.src = URL.createObjectURL(ficheiro); app.video.nome = ficheiro.name;
  video.onloadedmetadata = () => {
    app.video.wh = video.videoWidth && video.videoHeight ? [video.videoWidth, video.videoHeight] : null;
    if (app.dialogo) aplicarProporcao(); tempo.max = app.duracao().toFixed(2); res(app.video);
  };
  video.onerror = () => rej(new Error('Este browser não consegue abrir este vídeo. Experimenta um .mp4 (H.264).'));
});
function aplicarProporcao() {
  const p = app.dialogo && app.dialogo.ajustes && app.dialogo.ajustes.proporcao || 'video';
  const ar = PROPORCOES[p] || (app.video.wh ? app.video.wh[0] / app.video.wh[1] : 0.8);
  caixa.style.setProperty('--ar', String(ar)); app.ar = ar;
  motor.reiniciar(); motor.render(app.t);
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
function mostrarTempo() { tempo.value = app.t; tempoTxt.textContent = app.t.toFixed(1).replace('.', ',') + ' s'; }

let ultimo = null;
app.ocupado = false; // durante a exportação o motor é usado por ela
function ciclo(ts) {
  if (app.dialogo && !app.ocupado) {
    if (app.temVideo() && app.aTocar) app.t = video.currentTime;
    else if (app.aTocar) { if (ultimo != null) { app.t += Math.min(0.1, (ts - ultimo) / 1000); if (app.t > app.duracao()) { app.t = app.duracao(); app.tocar(false); } } ultimo = ts; }
    if (app.aTocar) { motor.render(app.t); mostrarTempo(); }
  }
  requestAnimationFrame(ciclo);
}

// ---------- passos ----------
function atualizarPassos() {
  for (const a of document.querySelectorAll('.passos a')) {
    const p = a.dataset.passo;
    if (p === 'analisar') a.hidden = !CAPACIDADES.podeAnalisar;
    const bloqueado = p !== 'carregar' && !app.dialogo;
    a.setAttribute('aria-disabled', String(bloqueado)); a.tabIndex = bloqueado ? -1 : 0;
    if (p === app.passo) a.setAttribute('aria-current', 'step'); else a.removeAttribute('aria-current');
  }
}
function mostrarPasso() {
  let p = location.hash.slice(1);
  if (!PASSOS.includes(p) || (p !== 'carregar' && !app.dialogo) || (p === 'analisar' && !CAPACIDADES.podeAnalisar)) p = app.dialogo ? 'corrigir' : 'carregar';
  app.passo = p; $('app').dataset.passo = p;
  $('ecra-carregar').hidden = p !== 'carregar';
  $('ecra-prova').hidden = !(p === 'corrigir' || p === 'ajustar');
  $('ecra-exportar').hidden = p !== 'exportar';
  $('painel-ajustar').hidden = p !== 'ajustar';
  $('painel-texto').hidden = p === 'ajustar';
  $('painel-dica').textContent = {
    carregar: 'A pré-visualização aparece aqui quando carregares a cena.',
    corrigir: 'Clica numa frase para a corrigir. Clica numa palavra da frase escolhida para a reescrever.',
    exportar: 'Exporta-se o que vês aqui, no tamanho que escolheres.',
  }[p] || '';
  atualizarPassos(); app.avisar('passo', p);
}
app.irPasso = p => { if (location.hash === '#' + p) mostrarPasso(); else location.hash = p; };
addEventListener('hashchange', mostrarPasso);

// ---------- teclado ----------
const aEscrever = el => el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName));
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
iniciarCarregar(app); iniciarProva(app); iniciarAjustar(app); iniciarExportar(app);
await Promise.all([document.fonts.load('100px "Dito"', 'ABÇÃ'), document.fonts.load('100px "Dito Serif"', 'ABÇÃ')]).catch(() => {});
motor.medirBase();
mostrarPasso();
requestAnimationFrame(ciclo);
window.__app = app; // para os testes
