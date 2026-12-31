// O microfone dentro da app, de ponta a ponta: falar, parar, corrigir, exportar, recarregar e retomar com o som.
// Uso: node testes/browser/microfone-app.mjs SOM.wav [pt|en] [segundos] [endereço]   (com testes/analise/servidor.mjs 8766 PASTA a correr)
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('/opt/node22/lib/node_modules/playwright');
const [som, lingua = 'pt', dur = 16, url = 'http://127.0.0.1:8766/index.html?modelos=local:/models/'] = process.argv.slice(2), pasta = process.env.SAIDA || '/tmp';
let falhas = 0; const ver = (n, ok, d = '') => { if (!ok) falhas++; console.log(`${ok ? 'ok ' : 'FALHA'} ${n}${d ? ' · ' + d : ''}`); };
const b = await chromium.launch({ ...(url.startsWith('https') && { proxy: { server: process.env.https_proxy } }), args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', `--use-file-for-fake-audio-capture=${som}%noloop`] });
const p = await (await b.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true })).newPage(), erros = [];
p.on('pageerror', e => erros.push(e.message)); p.on('console', m => m.type() === 'error' && erros.push(m.text().slice(0, 200)));
const app = (f, a) => p.evaluate(f, a), foto = n => p.screenshot({ path: `${pasta}/mic-app-${n}.png` }), letras = id => app(i => [...document.querySelectorAll(`#${i} .l`)].filter(l => +getComputedStyle(l).opacity > .1 && getComputedStyle(l).visibility === 'visible' && l.getBoundingClientRect().width > 0).length, id);
await p.goto(url); await p.waitForFunction(() => window.__app && crossOriginIsolated, null, { timeout: 20000 }); await p.waitForTimeout(800); await foto('0-entrada');
await p.click('#mic-abrir'); await p.waitForTimeout(200); ver('o passo Microfone abre e o de Analisar esconde-se', await p.isVisible('#ecra-microfone') && !(await p.isVisible('a[data-passo=analisar]')) && await p.isVisible('a[data-passo=microfone]')); await foto('1-antes');
await p.selectOption('#mic-lingua', lingua); await p.click('#mic-falar'); await p.waitForFunction(() => /distingue/.test(document.getElementById('mic-estado').textContent) && /com emoção/.test(document.getElementById('mic-estado').textContent), null, { timeout: 100000 }).catch(() => {});
ver('modelos abertos', await p.textContent('#mic-falar') === 'Falar', await p.textContent('#mic-estado'));
await p.click('#mic-falar'); let vistas = 0, cena = 0; for (let i = 0; i < dur; i++) { await p.waitForTimeout(1000); vistas = Math.max(vistas, await letras('palco-mic')); cena = Math.max(cena, await letras('palco')); if (i === dur - 5) await foto('2-a-falar'); if (i === dur - 4) { await p.keyboard.press('f'); await p.waitForTimeout(500); await foto('2-ecra-inteiro'); await p.keyboard.press('f'); } }
ver('a letra aparece no palco enquanto se fala, sem a cena de exemplo por trás', vistas > 3 && cena === 0, `${vistas} letras`);
ver('o texto vai-se escrevendo ao lado', await p.locator('#mic-texto li').count() > 0, `${await p.locator('#mic-texto li').count()} frases`);
const t0 = Date.now(); await p.click('#mic-falar'); await p.waitForTimeout(600); await foto('3-a-acabar');
if (!process.env.ESPERA && await p.waitForSelector('#mic-saltar:not([hidden])', { timeout: 3000 }).catch(() => null)) await p.click('#mic-saltar').catch(() => {});
await p.waitForSelector('#mic-continuar:not([hidden])', { timeout: 60000 }); console.log(`    acabou em ${((Date.now() - t0) / 1000).toFixed(1)} s · ${await p.textContent('#mic-estado')} · ${await p.textContent('#mic-atraso')}`); await foto('4-fim');
const g = await app(() => ({ frases: __app.dialogo.frases.length, dur: __app.videoDuracao, orig: __app.dialogo.origem.duracao, nome: __app.nomeJson }));
ver('a gravação abre-se na app com som e texto', g.frases > 0 && Math.abs(g.dur - g.orig) < .1, JSON.stringify(g));
await p.click('#mic-continuar'); await p.waitForTimeout(500); ver('Corrigir mostra as frases e o palco da cena', await p.locator('.frase').count() === g.frases && await letras('palco') > 0 && !(await p.isVisible('#palco-mic'))); await foto('5-corrigir');
await app(() => __app.irPara(0)); await app(() => __app.tocar(true)); await p.waitForTimeout(1500); ver('toca com o som da gravação', await app(() => __app.t > .8 && !document.getElementById('video').paused && !document.getElementById('video').error)); await app(() => __app.tocar(false));
await app(() => { location.hash = 'exportar'; }); await p.waitForTimeout(400); await p.check('input[name=saida][value=mp4]').catch(() => {}); console.log('    ' + await p.textContent('#s-mp4'));
await p.check('input[name=saida][value=mov]'); await p.fill('#exp-ate', '1'); const [d] = await Promise.all([p.waitForEvent('download', { timeout: 60000 }), p.click('#exp-ir')]); ver('exporta a camada', /\.mov$/.test(d.suggestedFilename()), d.suggestedFilename());
await p.goto(url); await p.reload(); await p.waitForFunction(() => window.__app); await p.waitForTimeout(800); await p.click('#lista-recentes button'); await p.waitForFunction(() => __app.passo === 'corrigir', null, { timeout: 8000 }).catch(() => {});
ver('depois de recarregar, retoma-se a gravação com o som', await app(n => __app.dialogo?.frases.length === n && __app.videoDuracao > 1, g.frases));
ver('sem erros na página', !erros.length, erros.join(' | ')); await b.close(); process.exit(falhas ? 1 : 0);
