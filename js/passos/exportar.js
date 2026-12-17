// Passo Exportar · sequência PNG transparente num .zip (como na v40) e o .json corrigido.
import { CAPACIDADES } from '../capacidades.js';
import { serializar } from '../dados.js';
import { exportarSequencia, fontesEmbutidas, tamanhoSaida, descarregar } from '../exportar/fotogramas.js';

const $ = id => document.getElementById(id);
const mb = b => (b / 1048576).toFixed(1).replace('.', ',');
const lerNum = id => { const v = parseFloat(String($(id).value).replace(',', '.')); return isFinite(v) ? v : 0; }; // aceita 12,5 e 12.5
const pôrNum = (id, v) => { $(id).value = (+v).toFixed(1).replace('.', ','); };
const duracaoTxt = s => s < 60 ? `${Math.max(1, Math.round(s))} s` : `${Math.round(s / 60)} min`;
// medido no Chrome do contentor: ~40 ms e ~32 KB por imagem de 1080×1350; escala com os píxeis
const MS_REF = 40, KB_REF = 32, PX_REF = 1080 * 1350;

export function iniciarExportar(app) {
  const msg = $('exp-msg'); let cancelar = false;
  const base = () => ((app.nomeJson || 'cena').replace(/\.json$/i, '').replace(/\.dialogo.*$/, '').replace(/[^\w-]+/g, '_')) || 'cena';
  const palco = () => app.motor.palco.el;
  const tamanho = () => tamanhoSaida(app.ar || palco().clientWidth / palco().clientHeight, 1, $('exp-tamanho').value, app.video.wh);

  function info() {
    if (!app.dialogo) return;
    const [w, h] = tamanho(), fps = +$('exp-fps').value;
    const n = Math.max(0, Math.round((lerNum('exp-ate') - lerNum('exp-de')) * fps));
    const k = (w * h) / PX_REF, seg = n * MS_REF * k / 1000, megas = n * KB_REF * k / 1024;
    $('exp-info').textContent = `Vai sair: ${w}×${h} px, ${n} imagens (${fps} por segundo). Cerca de ${duracaoTxt(seg)} a exportar e ${megas < 10 ? megas.toFixed(1).replace('.', ',') : Math.round(megas)} MB no .zip.`;
    $('exp-info').classList.toggle('aviso', n > 1000);
    if (n > 1000) $('exp-info').textContent += ' São muitas imagens: deixa o separador aberto e à frente até acabar.';
  }
  function tudo() { pôrNum('exp-de', 0); pôrNum('exp-ate', app.duracao()); info(); }
  ['exp-tamanho', 'exp-fps', 'exp-de', 'exp-ate'].forEach(id => $(id).addEventListener('input', info));
  $('exp-tudo').addEventListener('click', tudo);
  $('exp-safari').hidden = CAPACIDADES.podeExportar;
  $('exp-ir').disabled = !CAPACIDADES.podeExportar;

  $('exp-ir').addEventListener('click', async () => {
    const fps = +$('exp-fps').value, t0 = Math.max(0, lerNum('exp-de')), t1 = Math.min(app.duracao(), Math.max(t0, lerNum('exp-ate')));
    if (Math.round((t1 - t0) * fps) < 1) { msg.textContent = 'O intervalo está vazio: escolhe “De” e “Até”.'; return; }
    const [OW, OH] = tamanho(), estavaATocar = app.aTocar, reduzido = app.motor.movimentoReduzido;
    app.tocar(false); app.ocupado = true; cancelar = false;
    app.motor.definirMovimentoReduzido(false); // exporta-se sempre o movimento todo, peça o sistema o que pedir
    $('exp-ir').disabled = true; $('exp-parar').hidden = false; $('exp-progresso').hidden = false; $('exp-barra').style.width = '0';
    msg.textContent = 'A preparar as fontes…';
    let r = null, erro = null;
    try {
      const fontes = await fontesEmbutidas(app.fontes);
      const aj = app.dialogo.ajustes || {};
      r = await exportarSequencia(app.motor, {
        t0, t1, fps, OW, OH, base: base(), fontes,
        cancelado: () => cancelar,
        aoProgresso: (feitos, total, falta) => {
          $('exp-barra').style.width = (100 * feitos / total).toFixed(1) + '%';
          msg.textContent = `A exportar: ${feitos} de ${total} imagens · falta ${falta < 60 ? Math.ceil(falta) + ' s' : Math.ceil(falta / 60) + ' min'}`;
        },
        leiaMe: n => [
          'Camada transparente do Visualizador de Diálogo',
          `Cena: ${app.nomeJson || 'exemplo'}`, `Vídeo: ${app.video.nome || '(nenhum)'}`,
          `Tamanho: ${OW}x${OH} px`, `Imagens por segundo: ${fps}`,
          `Intervalo: ${t0.toFixed(2)} s a ${(t0 + n / fps).toFixed(2)} s (${n} imagens; a imagem 00000 é o segundo ${t0.toFixed(2)})`,
          `Cor: ${aj.cor && aj.cor.modo === 'unica' ? aj.cor.unica : 'por voz e emoção'} · ajustes guardados no .json`,
          `Importar no editor como sequência de imagens a ${fps} imagens por segundo e pôr por cima do vídeo.`, '',
        ].join('\r\n'),
      });
    } catch (e) { erro = e; }
    app.motor.definirMovimentoReduzido(reduzido);
    app.ocupado = false; app.irPara(app.t, true); if (estavaATocar) app.tocar(true);
    $('exp-ir').disabled = !CAPACIDADES.podeExportar; $('exp-parar').hidden = true; $('exp-progresso').hidden = true;
    if (erro) { msg.textContent = erro.name === 'SecurityError' ? 'Este browser não deixa copiar o palco para imagem (acontece no Safari). Abre a app no Chrome, no Edge ou no Firefox.' : `A exportação falhou: ${erro.message || erro}`; return; }
    if (!r) { msg.textContent = 'Exportação cancelada.'; return; }
    const nome = `${base()}_camada_${OW}x${OH}_${fps}fps.zip`;
    window.__ultimoZip = r.zip;
    try { await descarregar(r.zip, nome, 'application/zip'); msg.textContent = `Guardado: ${nome} (${mb(r.zip.size)} MB, ${r.n} imagens).`; }
    catch (e) { msg.textContent = e && e.code === 'declined' ? 'Descarga cancelada.' : `Não foi possível descarregar aqui (${(e && e.code) || 'erro'}).`; }
  });
  $('exp-parar').addEventListener('click', () => { cancelar = true; });

  $('exp-json').addEventListener('click', async () => {
    const nome = base() + '.corrigido.dialogo.json';
    try { await descarregar(serializar(app.dialogo), nome, 'application/json'); msg.textContent = `Guardado: ${nome}.`; }
    catch (e) { msg.textContent = e && e.code === 'declined' ? 'Descarga cancelada.' : `Não foi possível descarregar aqui (${(e && e.code) || 'erro'}).`; }
  });

  // formato: proporção e cor da camada (mudam também a pré-visualização)
  const corAtual = () => ({ modo: $('cor-modo').value, unica: $('cor-unica').value });
  const guardar = (ajustes, m) => app.alterar({ ...app.dialogo, ajustes }, m);
  $('cor-modo').addEventListener('change', () => guardar({ ...(app.dialogo.ajustes || {}), cor: corAtual() }, $('cor-modo').value === 'unica' ? 'uma só cor' : 'cor por voz e emoção'));
  $('cor-unica').addEventListener('input', () => app.preverCor(corAtual()));
  $('cor-unica').addEventListener('change', () => guardar({ ...(app.dialogo.ajustes || {}), cor: corAtual() }, `cor única ${$('cor-unica').value}`));
  $('proporcao').addEventListener('change', () => guardar({ ...(app.dialogo.ajustes || {}), proporcao: $('proporcao').value }, `proporção ${$('proporcao').selectedOptions[0].textContent}`));
  function formato() {
    const aj = app.dialogo.ajustes || {}, cor = aj.cor || { modo: 'voz', unica: '#f3ecdf' };
    $('cor-modo').value = cor.modo; $('cor-unica').value = cor.unica || '#f3ecdf'; $('cor-unica-l').hidden = cor.modo !== 'unica';
    $('proporcao').value = aj.proporcao || 'video';
    $('proporcao').options[0].textContent = app.video.wh ? `Do vídeo (${app.video.wh[0]}×${app.video.wh[1]})` : 'Do vídeo (sem vídeo: 4:5)';
    $('exp-movimento').hidden = !matchMedia('(prefers-reduced-motion: reduce)').matches;
  }

  app.ouvir((tipo, dado) => {
    if (app.passo !== 'exportar' || !app.dialogo) return;
    if (tipo === 'passo') { formato(); if (lerNum('exp-ate') <= 0) tudo(); else info(); }
    if (tipo === 'dialogo') { formato(); info(); }
  });
}
