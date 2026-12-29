// Fala corrida, sem uma única pausa: vê-se cada frase inteira, já com emoção? Uso: node testes/analise/servidor.mjs 8766 &  node testes/browser/corrida.mjs
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('/opt/node22/lib/node_modules/playwright'), S = process.env.SAIDA || '/tmp/shots';
const b = await chromium.launch(), pg = await b.newPage({ viewport: { width: 1366, height: 700 } }), erros = []; pg.on('pageerror', e => erros.push(e.message));
await pg.goto('http://127.0.0.1:8766/testes/browser/pagina-microfone.html?corrida'); await pg.waitForFunction('window.pronto');
const ok = (n, c, d = '') => { console.log(`${c ? 'ok ' : 'FALHA'} ${n}${d ? ' · ' + d : ''}`); if (!c) process.exitCode = 1; }, vistas = new Set(), emo = new Map(), ecras = [];
for (let t = 0.1, i = 0; t < 12.5; t += 0.1, i++) { await pg.evaluate(a => avancar(a), t); const e = await pg.evaluate(() => noEcra()); if (e) { e.ks.forEach(k => vistas.add(k)); ecras.push(e.ks); emo.set(e.id, [...(emo.get(e.id) || []), e.emo]); } if (t > 4 && t < 8.1 || i % 6 === 0) await pg.screenshot({ path: `${S}/corrida-${t.toFixed(1).padStart(4, '0')}.png` }); }
const f = await pg.evaluate(() => sessao.frases.map(f => ({ id: f.id, ks: f.palavras.map(w => w.k), n: f.palavras.map(w => w.texto).join(' ') }))), dadas = f.slice(0, -1).flatMap(q => q.ks);
ok('sem erros', !erros.length && !await pg.evaluate(() => window.erro), erros.join(' | '));
ok('todas as palavras das frases acabadas passaram pelo ecrã', dadas.every(k => vistas.has(k)), `${dadas.filter(k => vistas.has(k)).length} de ${dadas.length}`);
ok('nunca há palavras de duas frases ao mesmo tempo no ecrã', ecras.every(ks => f.filter(q => ks.some(k => q.ks.includes(k))).length <= 1));
for (const q of f.slice(0, -1)) console.log('  ', q.n, '|', [...new Set(emo.get(q.id) || ['nunca vista'])].join(' → '));
ok('da segunda frase em diante, a emoção está lá desde a primeira imagem', f.slice(1, -1).every(q => emo.get(q.id)?.[0] === 'alegria'));
await b.close();
