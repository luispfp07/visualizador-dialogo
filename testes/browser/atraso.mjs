// Uso: node testes/analise/servidor.mjs 8766 PASTA &  node testes/browser/atraso.mjs SOM.f32 [de] [segundos] [base] [porPalavra]
import { createRequire } from 'node:module'; import { readFileSync } from 'node:fs';
const { chromium } = createRequire(import.meta.url)('/opt/node22/lib/node_modules/playwright');
const [som, de = '0', dur = '30', base = '0.5', pp = '0.05'] = process.argv.slice(2), b = await chromium.launch(), p = await b.newPage(), d = readFileSync(som);
p.on('pageerror', e => console.log('ERRO', e.message)); await p.goto((process.env.URL_APP || 'http://127.0.0.1:8766') + '/testes/browser/pagina-atraso.html'); await p.waitForFunction('window.pronto');
const x = Array.from(new Float32Array(d.buffer, d.byteOffset, d.length / 4).slice(+de * 16000, (+de + +dur) * 16000));
const r = await p.evaluate(a => simular(a), { x, base: +base, porPalavra: +pp }), P = r.passagens; delete r.passagens;
console.log(JSON.stringify(r)); console.log('leituras [quando, s de som, palavras, custo]:', JSON.stringify(P)); await b.close();
