// Passo Exportar · sequência PNG transparente num .zip (como na v40) e o .json corrigido.
import { CAPACIDADES } from '../capacidades.js';
import { serializar } from '../dados.js';
import { exportarSequencia, fontesEmbutidas, tamanhoSaida, descarregar } from '../exportar/fotogramas.js';

const $ = id => document.getElementById(id);
const mb = b => (b / 1048576).toFixed(1).replace('.', ',');

export function iniciarExportar(app) {
  const msg = $('exp-msg'); let cancelar = false;
  const base = () => ((app.nomeJson || 'cena').replace(/\.json$/i, '').replace(/\.dialogo.*$/, '').replace(/[^\w-]+/g, '_')) || 'cena';
  const palco = () => app.motor.palco.el;
  const tamanho = () => tamanhoSaida(app.ar || palco().clientWidth / palco().clientHeight, 1, $('exp-tamanho').value, app.video.wh);

  function info() {
    if (!app.dialogo) return;
    const [w, h] = tamanho(), fps = +$('exp-fps').value;
    const n = Math.max(0, Math.round((+$('exp-ate').value - +$('exp-de').value) * fps));
    $('exp-info').textContent = `Vai sair: ${w}×${h} px, ${n} imagens (${fps} por segundo).`;
  }
  function tudo() { $('exp-de').value = 0; $('exp-ate').value = app.duracao().toFixed(1); info(); }
  ['exp-tamanho', 'exp-fps', 'exp-de', 'exp-ate'].forEach(id => $(id).addEventListener('input', info));
  $('exp-tudo').addEventListener('click', tudo);
  $('exp-safari').hidden = CAPACIDADES.podeExportar;
  $('exp-ir').disabled = !CAPACIDADES.podeExportar;

  $('exp-ir').addEventListener('click', async () => {
    const fps = +$('exp-fps').value, t0 = Math.max(0, +$('exp-de').value || 0), t1 = Math.min(app.duracao(), Math.max(t0, +$('exp-ate').value || 0));
    if (Math.round((t1 - t0) * fps) < 1) { msg.textContent = 'O intervalo está vazio: escolhe "De" e "Até".'; return; }
    const [OW, OH] = tamanho(), estavaATocar = app.aTocar;
    app.tocar(false); app.ocupado = true; cancelar = false;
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
    app.ocupado = false; app.motor.reiniciar(); app.irPara(app.t); if (estavaATocar) app.tocar(true);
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

  app.ouvir((tipo, dado) => { if (tipo === 'passo' && dado === 'exportar') { if (+$('exp-ate').value <= 0) tudo(); else info(); } });
}
