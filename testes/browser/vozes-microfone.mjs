// Duas pessoas ao microfone, com um guião. Uso: node testes/analise/servidor.mjs 8766 &  node testes/browser/vozes-microfone.mjs
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('/opt/node22/lib/node_modules/playwright'), S = process.env.SAIDA || '/tmp/shots';
const b = await chromium.launch(), pg = await b.newPage({ viewport: { width: 1366, height: 700 } }), erros = []; pg.on('pageerror', e => erros.push(e.message));
await pg.goto('http://127.0.0.1:8766/testes/browser/pagina-microfone.html?vozes'); await pg.waitForFunction('window.pronto');
const ok = (n, c, d = '') => { console.log(`${c ? 'ok ' : 'FALHA'} ${n}${d ? ' · ' + d : ''}`); if (!c) process.exitCode = 1; }, ecras = [];
for (let t = 0.1, i = 0; t < 18.5; t += 0.1, i++) { await pg.evaluate(a => avancar(a), t); const e = await pg.evaluate(() => { const m = noEcra(), L = palco.motor.palco.letters.filter(o => +o.el.style.opacity > .5); return m && L.length && { ...m, voz: palco.visivel.voz, cor: getComputedStyle(L[0].el).color, x: letras()[0]?.[1], y: letras()[0]?.[2] }; }); if (e) ecras.push({ t, ...e }); if (i % 3 === 0) await pg.screenshot({ path: `${S}/vozes-${t.toFixed(1).padStart(4, '0')}.png` }); }
const W = await pg.evaluate(() => sessao.frases.map(f => ({ voz: f.voz, p: f.palavras.map(w => [w.k, w.texto, w.mostrada, w.inicio]) }))), T = W.map(f => `${f.voz}: ${f.p.map(w => w[1]).join(' ')}`);
for (const f of W) console.log('  ', f.voz, f.p.map(w => `${w[1]}@${w[2].toFixed(1)}`).join(' '));
ok('sem erros', !erros.length && !await pg.evaluate(() => window.erro), erros.join(' | ') || await pg.evaluate(() => window.erro) || '');
ok('cada frase é da pessoa certa, também na interrupção', T.join('|') === ['A: Então conta lá como correu a viagem.', 'B: Correu bem mas choveu todos os dias.', 'A: E o hotel era bom?', 'B: Era ótimo e tinha vista para', 'A: Desculpa tenho mesmo de sair agora.', 'B: Pronto depois falamos com mais calma.'].join('|'));
ok('todas as palavras passam pelo ecrã', W.flatMap(f => f.p).every(w => ecras.some(e => e.ks.includes(w[0]))), W.flatMap(f => f.p).filter(w => !ecras.some(e => e.ks.includes(w[0]))).map(w => w[1]).join());
const de = v => ecras.filter(e => e.voz === v), meio = L => L.sort((x, y) => x - y)[L.length >> 1], azul = v => meio(de(v).map(e => +e.cor.match(/\d+/g)[2])); ok('cada pessoa tem a sua cor e o seu lugar', azul('B') > 200 && azul('A') < 120 && meio(de('B').map(e => e.y)) > 300 && meio(de('A').map(e => e.y)) < 200, `azul ${azul('A')} / ${azul('B')}`);
await b.close();
