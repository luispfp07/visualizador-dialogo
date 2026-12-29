// O microfone de ponta a ponta no Chromium, com um ficheiro .wav a fazer de microfone.
// Uso: node testes/analise/servidor.mjs 8766 PASTA_MODELOS &  node testes/analise/microfone.mjs SOM.wav [segundos] [tamanho] [wasm|webgpu] [emocao]
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('/opt/node22/lib/node_modules/playwright');
const [som, dur = '20', tamanho = 'tiny', disp = 'wasm', emo = ''] = process.argv.slice(2), SAIDA = process.env.SAIDA || '/tmp/shots';
const args = ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', `--use-file-for-fake-audio-capture=${som}%noloop`];
if (disp === 'webgpu') args.push('--enable-unsafe-webgpu', '--use-webgpu-adapter=swiftshader', '--enable-features=Vulkan');
const b = await chromium.launch({ args }), pg = await b.newPage({ viewport: { width: 1366, height: 768 } }), erros = [];
pg.on('pageerror', e => erros.push(e.message)); pg.on('console', m => { if (m.type() === 'error') erros.push(m.text().slice(0, 300)); });
await pg.goto(`http://127.0.0.1:8766/microfone.html?modelos=local:/models/&tamanho=${tamanho}&dispositivo=${disp}`);
await pg.screenshot({ path: `${SAIDA}/mic-inicio.png` });
if (!emo) await pg.uncheck('#com-emocao'); await pg.click('#preparar');
await pg.waitForFunction(() => !document.getElementById('falar').disabled || !document.getElementById('aviso').hidden && document.getElementById('barra').hidden, null, { timeout: 170000 });
if (emo) await pg.waitForFunction(() => /com emoção/.test(document.getElementById('estado').textContent), null, { timeout: 120000 });
console.log('preparado:', await pg.textContent('#estado'), '|', await pg.textContent('#aviso')); await pg.click('#falar');
for (let i = 1; i <= +dur; i++) { await pg.waitForTimeout(1000); if (i % 2 === 0) await pg.screenshot({ path: `${SAIDA}/mic-${String(i).padStart(2, '0')}.png` }); }
await pg.click('#falar'); await pg.waitForSelector('#guardar:not([hidden])', { timeout: 120000 }).catch(() => {});
console.log(await pg.textContent('#estado'), '|', await pg.textContent('#medidor'));
console.log(JSON.stringify(await pg.evaluate(() => { const s = __sessao, d = s.dialogo('pt'); return { passagens: s.passagens.map(Math.round), frases: d.frases.map(f => [f.inicio, f.fim, f.emocao, f.palavras.map(w => `${w.texto}(${w.intensidade})`).join(' ')]) }; }), null, 1));
console.log(erros.length ? 'ERROS ' + erros.join(' | ') : 'sem erros'); await b.close();
