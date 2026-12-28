// Fluxo completo da app no browser (Parte A): carregar, corrigir, ajustar, exportar, retomar.
// Uso: node testes/browser/fluxo.mjs   (servidor http-server na raiz de project-files, porta 8765)
import { createRequire } from 'node:module';
import { readFileSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
const require = createRequire(import.meta.url);
const { chromium } = require('/opt/node22/lib/node_modules/playwright');

const URL_APP = 'http://127.0.0.1:8765/app/codigo/index.html';
const AQUI = new URL('.', import.meta.url).pathname;
const resultados = [];
const verificar = (nome, ok, detalhe = '') => { resultados.push(ok); console.log(`${ok ? 'ok ' : 'FALHA'} ${nome}${detalhe ? ' · ' + detalhe : ''}`); };

const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
const pg = await ctx.newPage();
const erros = []; pg.on('pageerror', e => erros.push(e.message));
const app = (f, a) => pg.evaluate(f, a);

await pg.goto(URL_APP); await pg.waitForTimeout(800);
// letras visíveis no palco (para apanhar o palco vazio ao mudar de passo)
const letras = () => app(() => [...document.querySelectorAll('#palco .l')].filter(l => +getComputedStyle(l).opacity > 0.1 && l.getBoundingClientRect().width > 0).length);
await pg.waitForTimeout(1200);
verificar('sem cena: o palco mostra a cena de exemplo a tocar (28 dez) e o interruptor do vídeo está desligado', !(await pg.isVisible('#palco-vazio')) && await letras() > 0 && await pg.isDisabled('#mostrar-video'));

// --- Carregar ---
await pg.setInputFiles('#f-json', { name: 'mau.json', mimeType: 'application/json', buffer: Buffer.from('olá') });
await pg.waitForTimeout(200);
verificar('json inválido dá erro persistente e não abre nada', await pg.isVisible('#erro-carregar') && /não é um ficheiro de diálogo/.test(await pg.textContent('#erro-carregar')) && await pg.isDisabled('#continuar'));

await pg.setInputFiles('#f-json', `${AQUI}../../exemplos/hereditary.dialogo.json`);
await pg.waitForTimeout(400);
verificar('só .json: palco 4:5 e duração do diálogo', await app(() => Math.abs(__app.ar - 0.8) < 1e-6 && Math.abs(__app.duracao() - __app.motor.duracao()) < 1e-6),
  await app(() => `ar ${__app.ar}, ${__app.duracao().toFixed(1)} s`));

await pg.setInputFiles('#f-video', `${AQUI}media/curta.webm`);
await pg.waitForTimeout(1000);
verificar('vídeo mais curto que o diálogo: tempo vai até ao fim do diálogo', await app(() => __app.duracao() > 200 && __app.video.wh && Math.abs(__app.ar - __app.video.wh[0] / __app.video.wh[1]) < 0.01),
  await app(() => `vídeo ${__app.video.wh}, ar ${__app.ar.toFixed(3)}, duração ${__app.duracao().toFixed(1)} s`));
verificar('vídeo por trás do texto', await app(() => { const v = document.getElementById('video'), p = document.getElementById('palco'); return v.parentNode === p.parentNode && getComputedStyle(v).visibility === 'visible'; }));
await pg.click('#mostrar-video');
verificar('interruptor Vídeo esconde o vídeo', await app(() => getComputedStyle(document.getElementById('video')).visibility === 'hidden'));
await pg.click('#mostrar-video');
verificar('interruptor Vídeo volta a mostrá-lo', await app(() => getComputedStyle(document.getElementById('video')).visibility === 'visible'));

// --- Corrigir ---
await pg.click('#continuar'); await pg.waitForTimeout(300);
await app(() => __app.tocar(false)); // o vídeo de teste (12 s) é mais curto que o diálogo: a tocar, o tempo ficaria preso no fim do vídeo
const idx = await app(() => __app.dialogo.frases.findIndex(f => f.palavras.map(w => w.texto).join(' ') === 'I am your mother!'));
const linha = `.frase[data-id="${await app(i => __app.dialogo.frases[i].id, idx)}"]`;
await pg.click(linha); await pg.waitForTimeout(200);
await pg.click(`${linha} .pal[data-i="3"]`); await pg.keyboard.type('mum!'); await pg.keyboard.press('Enter'); await pg.waitForTimeout(200);
verificar('reescrever palavra', (await pg.textContent(`${linha} .txt`)).trim() === 'I am your mum!');
await pg.keyboard.press('Control+z'); await pg.waitForTimeout(200);
verificar('Ctrl+Z desfaz', (await pg.textContent(`${linha} .txt`)).trim() === 'I am your mother!');
await pg.keyboard.press('Control+Shift+z'); await pg.waitForTimeout(200);
verificar('Ctrl+Shift+Z refaz', (await pg.textContent(`${linha} .txt`)).trim() === 'I am your mum!');
await pg.selectOption(`${linha} #f-voz`, 'C'); await pg.waitForTimeout(200);
verificar('mudar a voz', await app(i => __app.dialogo.frases[i].voz === 'C', idx));
await pg.click(`${linha} .pal[data-i="2"]`); await pg.waitForTimeout(100);
verificar('barra da palavra aparece junto à palavra', await app(l => { const b = document.querySelector(l + ' .barra-palavra').getBoundingClientRect(), w = document.querySelector(l + ' .pal[data-i="2"]').getBoundingClientRect(); return b.top >= w.bottom && b.top - w.bottom < 40; }, linha));
await pg.keyboard.press('Escape'); await pg.waitForTimeout(100);
verificar('Escape fecha a barra da palavra', await pg.locator(`${linha} .barra-palavra`).count() === 0);
await pg.click(`${linha} .pal[data-i="2"]`); await pg.waitForTimeout(100);
await pg.click(`${linha} .barra-palavra button:has-text("Nova frase")`); await pg.waitForTimeout(200);
verificar('cortar a frase a partir de uma palavra', await app(i => __app.dialogo.frases[i + 1].palavras.map(w => w.texto).join(' ') === 'your mum!', idx));
const ini0 = await app(i => __app.dialogo.frases[i].inicio, idx);
await pg.click(`${linha} details summary`); await pg.waitForTimeout(100);
await pg.click(`${linha} button[aria-label="Mover a frase 0,05 s mais tarde"]`); await pg.waitForTimeout(150);
verificar('o Tempo continua aberto depois de mexer', await pg.isVisible(`${linha} input[aria-label="Fim da frase, em segundos"]`));
verificar('mover a frase 0,05 s', Math.abs(await app(i => __app.dialogo.frases[i].inicio, idx) - ini0 - 0.05) < 0.002);
await pg.fill(`${linha} input[aria-label="Fim da frase, em segundos"]`, '68,5'); await pg.press(`${linha} input[aria-label="Fim da frase, em segundos"]`, 'Tab'); await pg.waitForTimeout(150);
verificar('escrever o fim da frase', await app(i => __app.dialogo.frases[i].fim, idx) === 68.5);
const n0 = await app(() => __app.dialogo.frases.length);
await pg.click(`.frase[data-id="${await app(i => __app.dialogo.frases[i + 1].id, idx)}"]`); await pg.waitForTimeout(100);
await pg.click('.frase.sel .escolha button:has-text("Calmo")'); await pg.waitForTimeout(150);
verificar('momento: escolher Calmo diretamente', await app(() => { const f = __app.dialogo.frases.find(x => x.id === __app.sel); return f.momento && f.momento_tipo === 'calmo'; }));
await pg.click('.frase.sel .escolha button:has-text("Nenhum")'); await pg.waitForTimeout(150);
await pg.click('.frase.sel button:has-text("Juntar à frase anterior")'); await pg.waitForTimeout(200);
verificar('juntar à anterior', await app(() => __app.dialogo.frases.length) === n0 - 1);
await pg.click('#ver-duvidas'); await pg.waitForTimeout(100);
verificar('filtro só dúvidas', await pg.locator('.frase').count() < 30 && await pg.locator('.frase').count() > 0, `${await pg.locator('.frase').count()} frases`);
await pg.click('#ver-todas');
await pg.focus(linha); await pg.keyboard.press('ArrowDown'); await pg.waitForTimeout(100);
verificar('seta para baixo muda de frase', await app(i => __app.sel === __app.dialogo.frases[i + 1].id, idx));

// --- Mudar de passo não deixa o palco vazio (crítico da auditoria) ---
await pg.click(linha); await pg.waitForTimeout(300);
const antes = await letras();
await app(() => { location.hash = 'ajustar'; }); await pg.waitForTimeout(300);
const emAjustar = await letras();
await app(() => { location.hash = 'exportar'; }); await pg.waitForTimeout(300);
const emExportar = await letras();
await app(() => { location.hash = 'corrigir'; }); await pg.waitForTimeout(300);
const deVolta = await letras();
verificar('palco com letras em todos os passos', antes > 0 && emAjustar > 0 && emExportar > 0 && deVolta > 0, `${antes} / ${emAjustar} / ${emExportar} / ${deVolta}`);

// --- Ajustar ---
await app(() => { location.hash = 'ajustar'; }); await pg.waitForTimeout(300);
await pg.click('.ambito .seg[data-ambito="voz"]'); // a frase escolhida no Corrigir continua escolhida await pg.waitForTimeout(100);
await pg.$eval('#aj-intensidade', r => { r.value = 0; r.dispatchEvent(new Event('input')); r.dispatchEvent(new Event('change')); }); await pg.waitForTimeout(600);
verificar('mexer num slider repete a frase escolhida', await app(() => __app.repetir && __app.repetir.id === __app.sel && __app.aTocar) && await pg.isVisible('#palco-rotulo'), await pg.textContent('#palco-rotulo'));
await app(() => __app.tocar(false));
verificar('intensidade 0 na voz C fica no .json', await app(() => __app.dialogo.ajustes.vozes.C.intensidade === 0));
await pg.click('.ambito .seg[data-ambito="frase"]'); await pg.waitForTimeout(100);
await pg.click('#aj-fluidez ~ .auto input'); await pg.waitForTimeout(100);
await pg.$eval('#aj-fluidez', r => { r.value = 0.2; r.dispatchEvent(new Event('input')); r.dispatchEvent(new Event('change')); }); await pg.waitForTimeout(600);
verificar('fluidez máxima da frase = 0,2', await app(() => __app.dialogo.ajustes.frases[__app.sel].fluidez === 0.2));
// teclado: 4 setas = um só passo no histórico, e o foco fica no slider
const nHist = await app(() => __app.hist.podeDesfazer ? 1 : 0);
await pg.focus('#aj-intensidade');
for (let k = 0; k < 4; k++) { await pg.keyboard.press('ArrowRight'); await pg.waitForTimeout(80); }
await pg.waitForTimeout(700);
verificar('setas no slider: o foco fica no slider', await app(() => document.activeElement && document.activeElement.id === 'aj-intensidade'));
await pg.keyboard.press('Control+z'); await pg.waitForTimeout(200);
verificar('setas no slider: um Ctrl+Z desfaz as 4', await app(() => (__app.dialogo.ajustes.frases[__app.sel] || {}).intensidade === undefined), String(nHist));
await pg.$eval('#aj-intensidade', r => { r.value = 1.5; r.dispatchEvent(new Event('input')); r.dispatchEvent(new Event('change')); }); await pg.waitForTimeout(600);
await pg.click('.esp:has(#aj-intensidade) .vem button'); await pg.waitForTimeout(200);
verificar('repor na frase volta a herdar da voz', /da voz C/.test(await pg.textContent('.esp:has(#aj-intensidade) .vem')), (await pg.textContent('.esp:has(#aj-intensidade) .vem')).trim());
verificar('espécimes da Melodia tremem', await pg.locator('.esp:has(#aj-melodia) .amostras span.vibra').count() === 4);
await pg.click('#seguir-ajustar'); await pg.waitForTimeout(300);
verificar('botão Continuar leva a Exportar', await app(() => __app.passo === 'exportar'));

// --- Exportar ---
// uma frase que o teste não mexeu (a escolhida tem palavras fora de ordem no tempo, de propósito)
await app(() => { const f = __app.dialogo.frases[30]; __app.irPara((f.inicio + f.fim) / 2, true); });
await pg.selectOption('#cor-modo', 'unica'); await pg.selectOption('#proporcao', '9:16'); await pg.waitForTimeout(400);
verificar('cor única e proporção 9:16 guardadas (Formato, em Exportar)', await app(() => __app.dialogo.ajustes.cor.modo === 'unica' && __app.dialogo.ajustes.proporcao === '9:16' && Math.abs(__app.ar - 9 / 16) < 1e-6));
verificar('palco com letras depois de mudar a proporção', await letras() > 0);
await pg.check('input[name="saida"][value="png"]');
await pg.fill('#exp-de', '66'); await pg.fill('#exp-ate', '68'); await pg.selectOption('#exp-tamanho', '720');
verificar('estimativa de tempo e tamanho', /50 imagens.*Cerca de .* MB/.test(await pg.textContent('#exp-info')), await pg.textContent('#exp-info'));
const [descarga] = await Promise.all([pg.waitForEvent('download', { timeout: 120000 }), pg.click('#exp-ir')]);
const zip = '/tmp/app-teste.zip'; await descarga.saveAs(zip);
const lista = JSON.parse(execFileSync('python3', ['-c', `import zipfile,json,io
from PIL import Image
z=zipfile.ZipFile("${zip}"); n=z.namelist(); png=[x for x in n if x.endswith(".png")]
im=Image.open(io.BytesIO(z.read(png[25]))); a=im.getchannel("A").getextrema() if im.mode=="RGBA" else None
print(json.dumps({"n":len(png),"leia":[x for x in n if x.endswith("LEIA-ME.txt")],"teste":z.testzip(),"modo":im.mode,"tam":im.size,"alfa":a}))`]).toString());
verificar('zip com 50 PNG transparentes + LEIA-ME', lista.n === 50 && lista.leia.length === 1 && lista.teste === null && lista.modo === 'RGBA' && lista.alfa[0] === 0 && lista.alfa[1] > 0, JSON.stringify(lista));
await pg.fill('#exp-de', '0'); await pg.fill('#exp-ate', '60');
await pg.click('#exp-ir'); await pg.waitForTimeout(700); const t0 = Date.now(); await pg.click('#exp-parar');
await pg.waitForFunction(() => /cancelada/.test(document.getElementById('exp-msg').textContent), null, { timeout: 5000 }).catch(() => {});
verificar('cancelar a exportação', /cancelada/.test(await pg.textContent('#exp-msg')), `${Date.now() - t0} ms`);
const [dj] = await Promise.all([pg.waitForEvent('download'), pg.click('#exp-json')]);
await dj.saveAs('/tmp/app-teste.json');
const jj = JSON.parse(readFileSync('/tmp/app-teste.json', 'utf8'));
verificar('.json guardado tem correções e ajustes', jj.ajustes && jj.ajustes.proporcao === '9:16' && jj.frases.some(f => f.palavras.map(w => w.texto).join(' ') === 'I am your mum!'));

// --- Retomar depois de recarregar ---
await pg.waitForTimeout(1000); // a guarda automática espera 0,8 s
await pg.reload(); await pg.waitForTimeout(800);
await pg.setInputFiles('#f-json', `${AQUI}../../exemplos/hereditary.dialogo.json`); await pg.waitForTimeout(400);
verificar('oferece retomar a sessão (e Continuar espera pela escolha)', await pg.isVisible('#retomar') && await pg.isDisabled('#continuar'), (await pg.textContent('#retomar-texto')).trim());
await pg.click('#retomar-sim'); await pg.waitForTimeout(300);
verificar('retomar repõe as correções', await app(() => __app.dialogo.frases.some(f => f.palavras.map(w => w.texto).join(' ') === 'I am your mum!')));

verificar('sem erros na página', erros.length === 0, erros.join(' | '));
await browser.close();
const falhas = resultados.filter(x => !x).length;
console.log(`\n${resultados.length - falhas} de ${resultados.length} verificações passaram`);
process.exit(falhas ? 1 : 0);
