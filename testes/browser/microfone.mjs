// O palco ao vivo com um guião (sem modelos). Uso: node testes/analise/servidor.mjs 8766 &  node testes/browser/microfone.mjs
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('/opt/node22/lib/node_modules/playwright'), S = process.env.SAIDA || '/tmp/shots';
const b = await chromium.launch(), pg = await b.newPage({ viewport: { width: 1366, height: 700 } }), erros = []; pg.on('pageerror', e => erros.push(e.message));
await pg.goto('http://127.0.0.1:8766/testes/browser/pagina-microfone.html'); await pg.waitForFunction('window.pronto');
const ok = (n, c, d = '') => { console.log(`${c ? 'ok ' : 'FALHA'} ${n}${d ? ' · ' + d : ''}`); if (!c) process.exitCode = 1; };
let ant = new Map(), pior = [0], ultimo = 0; const vistos = {}, serifas = new Set();
for (let t = 0.05; t < 14.5; t += 0.05) {
  await pg.evaluate(a => avancar(a), t); const L = await pg.evaluate(() => letras());
  for (const [k, x] of L) if (ant.has(k)) { const d = Math.abs(x - ant.get(k)); if (d > pior[0]) pior = [d, k, t.toFixed(2)]; }
  vistos[t.toFixed(2)] = await pg.evaluate(() => +document.querySelector('#palco .block:last-of-type').style.opacity); serifas.add(await pg.evaluate(() => [...document.querySelectorAll('#palco .l')].map(e => e.style.fontFamily).filter(Boolean).length > 0)); ant = new Map(L.map(l => [l[0], l[1]]));
  if (t - ultimo > 0.449) { ultimo = t; await pg.screenshot({ path: `${S}/vivo-${t.toFixed(2).padStart(5, '0')}.png` }); }
}
const r = await pg.evaluate(() => ({ erro: window.erro, atrasos: sessao.atrasos, f: sessao.frases.map(f => [f.emocao, f.fechada?.toFixed(2), f.sentida?.toFixed(2), f.palavras.map(w => `${w.texto}(${w.intensidade})@${w.mostrada.toFixed(2)}`).join(' ')]) }));
console.log(JSON.stringify(r, null, 1)); console.log('maior deslocação de uma letra em 0,05 s:', pior.join(' '));
ok('sem erros', !erros.length && !r.erro, erros.join(' | ')); ok('três frases com emoção', r.f.length === 3 && r.f.every(f => f[2]));
ok('o texto desaparece no silêncio, depois de se ver a emoção', vistos['8.00'] === 1 && vistos['9.05'] === 0, `${vistos['8.00']} ${vistos['9.05']}`);
ok('a letra não muda de família com poucas palavras ouvidas', serifas.size === 1);
await b.close();
