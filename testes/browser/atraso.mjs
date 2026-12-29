// Uso: node testes/analise/servidor.mjs 8766 PASTA &  node testes/browser/atraso.mjs SOM.f32 [pt|en] [de] [segundos] [custo por bloco, s]
import { createRequire } from 'node:module'; import { readFileSync } from 'node:fs';
const { chromium } = createRequire(import.meta.url)('/opt/node22/lib/node_modules/playwright');
const [som, idioma = 'pt', de = '0', dur = '30', custo = '0.3'] = process.argv.slice(2), b = await chromium.launch(), p = await b.newPage(), d = readFileSync(som);
p.on('pageerror', e => console.log('ERRO', e.message)); await p.goto((process.env.URL_APP || 'http://127.0.0.1:8766') + '/testes/browser/pagina-atraso.html'); await p.waitForFunction('window.pronto');
const x = Array.from(new Float32Array(d.buffer, d.byteOffset, d.length / 4).slice(+de * 16000, (+de + +dur) * 16000));
const { dialogo, ...r } = await p.evaluate(a => simular(a), { x, idioma, custo: +custo });
console.log(JSON.stringify(r)); for (const f of dialogo.frases) console.log(f.inicio, '-', f.fim, f.palavras.map(w => w.texto).join(' ')); await b.close();
