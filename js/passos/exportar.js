// Passo Exportar · sequência PNG transparente num .zip (como na v40) e o .json corrigido.
import { fotogramasPorImagem } from '../capacidades.js';
import { serializar } from '../dados.js';
import { fontesDaCena, pedirFontes } from '../fontes.js';
import { exportarSequencia, fontesEmbutidas, tamanhoSaida, descarregar } from '../exportar/fotogramas.js';
import { exportarCartaz, desenharCartaz, A3 } from '../exportar/cartaz.js';
import { exportarVetores } from '../exportar/vetores.js';
import { exportarMov, exportarMp4, capacidadesMp4 } from '../exportar/video.js';
import { escreverSrt, escreverVtt } from '../legendas.js';

const $ = id => document.getElementById(id);
const mb = b => (b / 1048576).toFixed(1).replace('.', ',');
const lerNum = id => { const v = parseFloat(String($(id).value).replace(',', '.')); return isFinite(v) ? v : 0; }; // aceita 12,5 e 12.5
const pôrNum = (id, v) => { $(id).value = (+v).toFixed(1).replace('.', ','); };
const duracaoTxt = s => s < 60 ? `${Math.max(1, Math.round(s))} s` : `${Math.round(s / 60)} min`;
// medido no Chrome, por imagem de 1080×1350; escala com os píxeis
const REF = { png: { ms: 60, kb: 80 }, mov: { ms: 95, kb: 130 }, mp4: { ms: 110, kb: 25 }, lado: { ms: 130, kb: 45 } }, PX_REF = 1080 * 1350;
const EXT = { png: 'zip', svg: 'zip', mov: 'mov', mp4: 'mp4', lado: 'mp4' };

export function iniciarExportar(app) {
  const msg = $('exp-msg'); let cancelar = false, mp4 = { video: false, som: false }, vista = null, escolhida = false, soVetores = false, cenaToda = true; // cenaToda: o intervalo acompanha a duração até alguém o mudar
  const saida = () => document.querySelector('input[name=saida]:checked').value;
  const radio = v => document.querySelector(`input[name=saida][value=${v}]`);
  const temImagem = () => !!app.video.wh;
  capacidadesMp4().then(c => { mp4 = c; radio('mp4').disabled = radio('lado').disabled = !c.video || soVetores; if (app.dialogo && app.passo === 'exportar') formato(); });
  for (const r of document.querySelectorAll('input[name=saida]')) r.addEventListener('change', () => { escolhida = true; info(); });
  app.intervalo = () => [Math.max(0, lerNum('exp-de')), Math.min(app.duracao(), lerNum('exp-ate'))];
  app.definirIntervalo = (qual, t) => { if (app.ocupado) return; cenaToda = false; const [a, b] = app.intervalo(); if (qual === 'de') pôrNum('exp-de', Math.min(t, b - 0.1)); else pôrNum('exp-ate', Math.max(t, a + 0.1)); info(); };
  const base = () => ((app.nomeJson || 'cena').replace(/\.(json|srt|vtt)$/i, '').replace(/\.dialogo.*$/, '').normalize('NFD').replace(/\p{M}/gu, '').replace(/[^\w-]+/g, '_')) || 'cena';
  const palco = () => app.motor.palco.el;
  const tamanho = () => tamanhoSaida(app.ar || palco().clientWidth / palco().clientHeight, 1, $('exp-tamanho').value, app.video.wh);

  // ---------- cartaz ----------
  const eCartaz = () => saida() === 'cartaz', opCartaz = async () => (await pedirFontes(fontesDaCena(app.dialogo)), { fontes: await fontesEmbutidas(app.fontes, fontesDaCena(app.dialogo)), urls: app.fontes, fundo: $('cartaz-fundo').value, titulo: $('cartaz-titulo').value.trim(), tipo: $('cartaz-tipo').value });
  let tCartaz = 0, serieCartaz = 0;
  function verCartaz(espera = 250) { // a pré-visualização é o próprio cartaz, em pequeno
    clearTimeout(tCartaz); const meu = ++serieCartaz, cv = $('palco-cartaz'), sim = eCartaz() && app.passo === 'exportar' && !!app.dialogo;
    if (sim) app.tocar(false); app.emCartaz = sim; $('app').classList.toggle('em-cartaz', sim); $('painel-dica').textContent = !sim && app.passo === 'exportar' ? 'Na linha do tempo, arrasta as pegas para exportar só uma parte.' : sim ? 'O cartaz leva a cena toda, com a cor e os ajustes que escolheste.' : $('painel-dica').textContent; app.avisar('intervalo');
    if (!sim) { cv.hidden = true; return; }
    tCartaz = setTimeout(async () => {
      if (app.ocupado) return;
      try { const c = await desenharCartaz(app.dialogo, { ...await opCartaz(), largura: 1100, cancelado: () => meu !== serieCartaz }); if (!c || meu !== serieCartaz) return; cv.width = c.width; cv.height = c.height; cv.getContext('2d').drawImage(c, 0, 0); cv.classList.toggle('sobre-papel', $('cartaz-fundo').value === 'transparente'); cv.hidden = false; }
      catch (e) { if (meu === serieCartaz) msg.textContent = `Não consegui desenhar o cartaz: ${e.message || e}.`; }
    }, espera);
  }
  $('cartaz-titulo').addEventListener('input', () => verCartaz(500));
  $('cartaz-fundo').addEventListener('change', () => { info(); verCartaz(0); });
  $('cartaz-tipo').addEventListener('change', info);
  for (const r of document.querySelectorAll('input[name=saida]')) r.addEventListener('change', () => verCartaz(0));

  function info() {
    if (!app.dialogo) return;
    const c = eCartaz(); $('exp-cartaz').hidden = !c; $('exp-medidas').hidden = $('proporcao-l').hidden = c; $('cor-tinta-l').hidden = c || $('cor-modo').value === 'unica'; $('cor-tinta-nota').hidden = c || $('cor-modo').value === 'unica' || $('cor-tinta').value !== 'auto';
    $('ext-cartaz').textContent = '.' + $('cartaz-tipo').value;
    if (c) { $('exp-ir').textContent = `Exportar .${$('cartaz-tipo').value}`; $('exp-info').classList.remove('aviso'); $('exp-info').textContent = `Vai sair: uma folha A3 ao alto (297 × 420 mm), ${$('cartaz-tipo').value === 'png' ? `${A3.W}×${A3.H} px, a 300 pontos por polegada` : 'com as letras em contornos, nítida em qualquer tamanho'}.`; return; }
    const [w0, h0] = tamanho(), fps = +$('exp-fps').value, dois = saida() === 'lado', w = dois && w0 <= h0 ? w0 * 2 : w0, h = dois && w0 > h0 ? h0 * 2 : h0;
    const [de, ate] = app.intervalo(), n = Math.max(0, Math.round((ate - de) * fps));
    const s = saida(); $('exp-fps-l').hidden = s === 'svg';
    if (s === 'svg') {
      const q = app.motor.frases.filter(p => p.end > de && p.start < ate).length;
      $('exp-ir').textContent = 'Exportar .zip'; app.avisar('intervalo'); $('exp-info').classList.remove('aviso');
      $('exp-info').textContent = `Vai sair: ${q === 1 ? '1 ficheiro' : `${q} ficheiros`} .svg de ${w}×${h} px, sem fundo. Cada frase fica inteira e parada, no sítio que ocupa no vídeo.`; return;
    }
    const k = (w * h) / PX_REF, seg = n * REF[s].ms * k / 1000, megas = n * REF[s].kb * k / 1024;
    $('exp-ir').textContent = `Exportar .${EXT[s]}`; app.avisar('intervalo');
    $('exp-info').textContent = `Vai sair: ${w}×${h} px, ${n} imagens (${fps} por segundo). Cerca de ${duracaoTxt(seg)} a exportar e ${megas < 10 ? megas.toFixed(1).replace('.', ',') : Math.round(megas)} MB.`;
    const parte = app.dialogo.frases.filter(f => f.inicio < de - 0.05 || f.fim > ate + 0.05), fora = parte.length, cortada = parte.some(f => f.inicio < ate - 0.05 && f.fim > de + 0.05);
    if (fora && n) $('exp-info').textContent += ` ${fora === 1 ? '1 frase fica' : `${fora} frases ficam`} de fora${cortada ? ', ou cortada' + (fora === 1 ? '' : 's') : ''}.`;
    $('exp-info').classList.toggle('aviso', n > 1000 || cortada);
    if (n > 1000) $('exp-info').textContent += ' São muitas imagens: deixa o separador aberto e à frente até acabar.';
  }
  // arredonda para cima: 27,84 s escritos como 27,8 cortavam o fim
  function tudo() { cenaToda = true; pôrNum('exp-de', 0); pôrNum('exp-ate', Math.ceil(app.duracao() * 10 - 1e-6) / 10); info(); }
  ['exp-de', 'exp-ate'].forEach(id => $(id).addEventListener('input', () => { cenaToda = false; }));
  ['exp-tamanho', 'exp-fps', 'exp-de', 'exp-ate'].forEach(id => $(id).addEventListener('input', info));
  $('exp-tudo').addEventListener('click', tudo);
  fotogramasPorImagem().then(n => { const sim = n > 0; $('exp-safari').hidden = sim; if (sim) return;
    soVetores = true; for (const r of document.querySelectorAll('input[name=saida]')) r.disabled = r.value !== 'svg'; radio('svg').checked = true; if (app.dialogo && app.passo === 'exportar') info(); }); // os vetores não passam por imagens

  $('exp-ir').addEventListener('click', async () => {
    if (eCartaz()) return cartaz();
    const s = saida(), fps = +$('exp-fps').value, t0 = Math.max(0, lerNum('exp-de')), t1 = Math.min(app.duracao(), Math.max(t0, lerNum('exp-ate')));
    if (t1 <= t0 || (s !== 'svg' && Math.round((t1 - t0) * fps) < 1)) { msg.textContent = 'O intervalo está vazio: escolhe “De” e “Até”.'; return; }
    const [OW, OH] = tamanho(), estavaATocar = app.aTocar, reduzido = app.motor.movimentoReduzido;
    app.tocar(false); app.ocupar(true); cancelar = false; $('exp-flutuante-txt').textContent = 'A exportar…';
    app.motor.definirMovimentoReduzido(false); // exporta-se sempre o movimento todo, peça o sistema o que pedir
    $('exp-ir').disabled = true; $('exp-parar').hidden = false; $('exp-parar').focus({ preventScroll: true }); $('exp-progresso').hidden = false; $('exp-barra').style.width = '0';
    msg.textContent = 'A preparar as fontes…'; const emVetores = s === 'svg';
    let r = null, erro = null;
    try {
      await pedirFontes(fontesDaCena(app.dialogo)); // as letras medem-se com a fonte já cá
      const fontes = emVetores ? null : await fontesEmbutidas(app.fontes, fontesDaCena(app.dialogo));
      const aj = app.dialogo.ajustes || {};
      let visto = false; app.verFundo(t0, t1).then(() => { visto = true; });
      for (; !visto && !cancelar; await new Promise(r => setTimeout(r, 50))) if (app.fundoPorVer()) msg.textContent = `A ver o vídeo por trás da letra: faltam ${app.fundoPorVer()} imagens`;
      const corTxt = `Cor: ${aj.cor && aj.cor.modo === 'unica' ? aj.cor.unica : `por voz e emoção, tinta ${{ clara: 'clara', escura: 'escura' }[aj.cor && aj.cor.tinta] || 'automática'}`} · ajustes guardados no .json`;
      if (emVetores) r = cancelar ? null : await exportarVetores(app.dialogo, {
        urls: app.fontes, SW: palco().clientWidth, SH: palco().clientHeight, OW, OH, t0, t1, tintaDe: app.tintaDe, cancelado: () => cancelar,
        aoProgresso: (a, b) => { $('exp-barra').style.width = (100 * a / b).toFixed(1) + '%'; msg.textContent = $('exp-flutuante-txt').textContent = `A desenhar os contornos: ${a} de ${b} frases`; },
        leiaMe: n => ['Vetores do Visualizador de Diálogo', `Cena: ${app.nomeJson || 'exemplo'}`, `Ficheiros: ${n} frases, pela ordem em que são ditas (número, voz, texto)`, `Tamanho: ${OW}x${OH} px, com cada frase no sítio que ocupa no vídeo`, corTxt,
          'As letras são contornos: não é preciso instalar a fonte. Cada palavra é um grupo e cada letra é uma forma.', ''].join('\r\n'),
      });
      else r = await ({ png: exportarSequencia, mov: exportarMov, mp4: exportarMp4, lado: exportarMp4 })[s](app.motor, {
        video: app.video.ficheiro || null, comImagem: temImagem(), comSom: mp4.som, fundo: getComputedStyle(document.documentElement).getPropertyValue('--p-palco-950').trim(),
        t0, t1, fps, OW, OH, base: base(), fontes, comparar: s === 'lado' ? app.dialogo : null,
        cancelado: () => cancelar,
        aoProgresso: (feitos, total, falta) => {
          $('exp-barra').style.width = (100 * feitos / total).toFixed(1) + '%';
          $('exp-flutuante-txt').textContent = `A exportar: ${Math.floor(100 * feitos / total)}%`;
          msg.textContent = `A exportar: ${feitos} de ${total} imagens · falta ${falta < 60 ? Math.ceil(falta) + ' s' : Math.ceil(falta / 60) + ' min'}`;
        },
        leiaMe: n => [
          'Camada transparente do Visualizador de Diálogo',
          `Cena: ${app.nomeJson || 'exemplo'}`, `Vídeo: ${app.video.nome || '(nenhum)'}`,
          `Tamanho: ${OW}x${OH} px`, `Imagens por segundo: ${fps}`,
          `Intervalo: ${t0.toFixed(2)} s a ${(t0 + n / fps).toFixed(2)} s (${n} imagens; a imagem 00000 é o segundo ${t0.toFixed(2)})`,
          corTxt,
          `Importar no editor como sequência de imagens a ${fps} imagens por segundo e pôr por cima do vídeo.`, '',
        ].join('\r\n'),
      });
    } catch (e) { erro = e; }
    app.motor.definirMovimentoReduzido(reduzido);
    app.ocupar(false); app.irPara(app.t, true); app.verFundo(); if (estavaATocar) app.tocar(true);
    { const volta = document.activeElement === $('exp-parar'); $('exp-ir').disabled = false; $('exp-parar').hidden = true; if (volta) $('exp-ir').focus({ preventScroll: true }); } $('exp-progresso').hidden = true;
    const avisar = () => { if (app.passo !== 'exportar') app.mensagem(msg.textContent); };
    if (erro) { msg.textContent = erro.name === 'SecurityError' ? 'Este browser não deixa copiar o palco para imagem (acontece em versões antigas do Safari). Abre a app no Chrome, no Edge ou no Firefox.' : `A exportação falhou: ${erro.message || erro}.`; avisar(); return; }
    if (!r) { msg.textContent = 'Exportação cancelada.'; avisar(); return; }
    const nome = emVetores ? `${base()}_vetores_${OW}x${OH}.zip` : `${base()}_${{ mp4: 'video', lado: 'comparacao' }[s] || 'camada'}_${s === 'lado' && OW <= OH ? OW * 2 : OW}x${s === 'lado' && OW > OH ? OH * 2 : OH}_${fps}fps.${EXT[s]}`;
    window.__ultimoFicheiro = r.ficheiro; // para os testes
    if (vista) URL.revokeObjectURL(vista); vista = null;
    try { await descarregar(r.ficheiro, nome, r.ficheiro.type); msg.textContent = `Guardado: ${nome} (${mb(r.ficheiro.size)} MB, ${r.n} ${emVetores ? (r.n === 1 ? 'frase' : 'frases') : 'imagens'}).${EXT[s] === 'mp4' && app.video.nome && !r.som ? ' Saiu sem som: este browser não grava AAC, ou o vídeo não tem som.' : ''}${s === 'mov' ? ' No editor, põe-no por cima do vídeo. Se o contorno ficar escuro, interpreta o alfa como “direto” (straight).' : ''}`; }
    catch (e) { msg.textContent = e && e.code === 'declined' ? 'Descarga cancelada.' : `Não foi possível descarregar aqui (${(e && e.code) || 'erro'}).`; }
    avisar();
  });
  async function cartaz() {
    app.tocar(false); app.ocupar(true); cancelar = false; $('exp-ir').disabled = true; $('exp-parar').hidden = false; $('exp-parar').focus({ preventScroll: true }); $('exp-progresso').hidden = false; $('exp-barra').style.width = '0'; msg.textContent = 'A compor o cartaz…';
    let r = null, erro = null; const op = await opCartaz().catch(e => { erro = e; });
    if (op) try { r = await exportarCartaz(app.dialogo, { ...op, cancelado: () => cancelar, aoProgresso: (a, b) => { $('exp-barra').style.width = (100 * a / b).toFixed(1) + '%'; $('exp-flutuante-txt').textContent = `A compor o cartaz: ${a} de ${b} falas`; } }); } catch (e) { erro = e; }
    app.ocupar(false); { const volta = document.activeElement === $('exp-parar'); $('exp-ir').disabled = false; $('exp-parar').hidden = true; if (volta) $('exp-ir').focus({ preventScroll: true }); } $('exp-progresso').hidden = true;
    if (erro || !r) { msg.textContent = erro ? `O cartaz falhou: ${erro.message || erro}.` : 'Exportação cancelada.'; if (app.passo !== 'exportar') app.mensagem(msg.textContent); return; }
    window.__ultimoFicheiro = r.ficheiro; const nome = `${base()}_cartaz_A3.${op.tipo}`;
    try { await descarregar(r.ficheiro, nome, r.ficheiro.type); msg.textContent = `Guardado: ${nome} (${mb(r.ficheiro.size)} MB).`; } catch (e) { msg.textContent = e && e.code === 'declined' ? 'Descarga cancelada.' : `Não foi possível descarregar aqui (${(e && e.code) || 'erro'}).`; }
    if (app.passo !== 'exportar') app.mensagem(msg.textContent);
  }
  for (const id of ['exp-parar', 'exp-flutuante-parar']) $(id).addEventListener('click', () => { cancelar = true; });

  $('exp-json').addEventListener('click', async () => {
    const nome = base() + '.corrigido.dialogo.json';
    try { await descarregar(serializar(app.dialogo), nome, 'application/json'); msg.textContent = `Guardado: ${nome}.`; }
    catch (e) { msg.textContent = e && e.code === 'declined' ? 'Descarga cancelada.' : `Não foi possível descarregar aqui (${(e && e.code) || 'erro'}).`; }
  });

  const legendas = async (ext, txt) => { const nome = `${base()}.${ext}`; try { await descarregar(txt, nome, 'text/plain'); msg.textContent = `Guardado: ${nome}.`; } catch (e) { msg.textContent = e && e.code === 'declined' ? 'Descarga cancelada.' : 'Não foi possível descarregar aqui.'; } };
  $('exp-srt').addEventListener('click', () => legendas('srt', escreverSrt(app.dialogo)));
  $('exp-vtt').addEventListener('click', () => legendas('vtt', escreverVtt(app.dialogo)));

  // formato: proporção e cor da camada (mudam também a pré-visualização)
  const corAtual = () => ({ modo: $('cor-modo').value, unica: $('cor-unica').value, tinta: $('cor-tinta').value });
  const guardar = (ajustes, m) => app.alterar({ ...app.dialogo, ajustes }, m);
  $('cor-modo').addEventListener('change', () => guardar({ ...(app.dialogo.ajustes || {}), cor: corAtual() }, $('cor-modo').value === 'unica' ? 'uma só cor' : 'cor por voz e emoção'));
  $('cor-tinta').addEventListener('change', () => guardar({ ...(app.dialogo.ajustes || {}), cor: corAtual() }, `tinta ${$('cor-tinta').selectedOptions[0].textContent.toLowerCase()}`));
  $('cor-unica').addEventListener('input', () => app.preverCor(corAtual()));
  $('cor-unica').addEventListener('change', () => guardar({ ...(app.dialogo.ajustes || {}), cor: corAtual() }, `cor única ${$('cor-unica').value}`));
  $('proporcao').addEventListener('change', () => guardar({ ...(app.dialogo.ajustes || {}), proporcao: $('proporcao').value }, `proporção ${$('proporcao').selectedOptions[0].textContent}`));
  function formato() {
    const aj = app.dialogo.ajustes || {}, cor = aj.cor || { modo: 'voz', unica: '#f3ecdf' };
    $('cor-modo').value = cor.modo; $('cor-unica').value = cor.unica || '#f3ecdf'; $('cor-unica-l').hidden = cor.modo !== 'unica';
    $('cor-tinta').value = cor.tinta || 'auto'; $('cor-tinta-l').hidden = cor.modo === 'unica'; $('cor-tinta-nota').hidden = cor.modo === 'unica' || $('cor-tinta').value !== 'auto';
    $('cor-tinta-nota').textContent = temImagem() ? 'Em cada frase, a tinta fica clara ou escura conforme o vídeo por trás. Se vais pôr a camada por cima de outro vídeo, escolhe Clara ou Escura.' : 'Sem vídeo carregado, a tinta fica clara.';
    $('proporcao').value = aj.proporcao || 'video';
    $('proporcao').options[0].textContent = app.video.wh ? `Do vídeo (${app.video.wh[0]}×${app.video.wh[1]})` : 'Do vídeo (sem vídeo: 4:5)';
    if (!escolhida && !soVetores) radio(mp4.video && temImagem() ? 'mp4' : 'mov').checked = true; // com vídeo, o mais pedido é o vídeo pronto
    $('s-mp4').textContent = !mp4.video ? 'Este browser não grava vídeo. Experimenta o Chrome ou o Edge.' : temImagem() ? `A letra por cima do vídeo${mp4.som ? ', com som' : ', sem som neste browser'}.` : `Sem imagem, sai a letra sobre fundo escuro${app.video.nome && mp4.som ? ', com som' : ''}.`;
    $('exp-movimento').hidden = !matchMedia('(prefers-reduced-motion: reduce)').matches;
  }

  app.ouvir((tipo, dado) => {
    if (tipo === 'passo' || tipo === 'dialogo') verCartaz(tipo === 'passo' ? 0 : 250);
    if (tipo === 'aberto') { cenaToda = true; msg.textContent = ''; $('cartaz-titulo').value = ((dado.origem || {}).ficheiro || app.nomeJson || '').replace(/\.[a-z0-9]{2,4}$/i, '').replace(/\s*\(cena de exemplo\)$/, ''); } // outra cena, outro intervalo
    if (app.passo !== 'exportar' || !app.dialogo) return;
    if (tipo === 'passo') { formato(); if (cenaToda) tudo(); else info(); }
    if (tipo === 'dialogo') { formato(); if (cenaToda) tudo(); else info(); }
  });
}
