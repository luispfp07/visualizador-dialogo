// Os efeitos ao vivo, com um guião: letra segura, início repetido, momentos, sussurro. Uso: node testes/analise/servidor.mjs 8766 &  node testes/browser/efeitos-microfone.mjs
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('/opt/node22/lib/node_modules/playwright'), S = process.env.SAIDA || '/tmp/shots';
const b = await chromium.launch(), pg = await b.newPage({ viewport: { width: 1366, height: 700 } }), erros = []; pg.on('pageerror', e => erros.push(e.message));
await pg.goto('http://127.0.0.1:8766/testes/browser/pagina-microfone.html?efeitos'); await pg.waitForFunction('window.pronto');
const ok = (n, c, d = '') => { console.log(`${c ? 'ok ' : 'FALHA'} ${n}${d ? ' · ' + d : ''}`); if (!c) process.exitCode = 1; }, ecras = [];
for (let t = 0.1, i = 0; t < 24.8; t += 0.1, i++) { await pg.evaluate(a => avancar(a), t); const e = await pg.evaluate(() => { const m = noEcra(), q = window.palco.motor.frases.at(-1); return m && { ...m, momento: q?.momento && q.mtipo, sus: !!q?.src.sussurro, flu: q?._flu, pos: letras() }; }); ecras.push({ t, ...e }); if (i % 3 === 0) await pg.screenshot({ path: `${S}/efeito-${t.toFixed(1).padStart(4, '0')}.png` }); }
const W = await pg.evaluate(() => sessao.frases.map(f => ({ id: f.id, sussurro: f.sussurro, p: f.palavras.map(w => ({ k: w.k, t: w.texto, i: w.inicio, f: w.fim, h: w.prolongar, m: w.momento_tipo, v: w.mostrada, vt: w.medidas.variacao_tom_st })) }))), P = W.flatMap(f => f.p), de = t => P.find(w => w.t.startsWith(t));
for (const f of W) console.log('  ', f.sussurro ? '(sussurro)' : '', f.p.map(w => `${w.t}${w.h >= 0 ? `[${w.t[w.h]}]` : ''}${w.m ? `<${w.m}>` : ''}@${w.v.toFixed(1)}`).join(' '));
ok('sem erros', !erros.length && !await pg.evaluate(() => window.erro), erros.join(' | ') || await pg.evaluate(() => window.erro) || '');
ok('só a vogal segura se prolonga', P.filter(w => w.h >= 0).map(w => w.t).join() === 'tão' && de('tão').h === 1);
ok('só os dois momentos previstos', P.filter(w => w.m).map(w => w.t + ':' + w.m).join() === 'NUNCA:forte,Mar.:calmo', P.filter(w => w.m).map(w => w.t + ':' + w.m).join());
const n = de('NUNCA'), nE = ecras.filter(e => e.ks?.includes(n.k) && e.momento === 'forte'); ok('o momento forte tem o ecrã só para si, pelo menos 0,8 s', nE.length >= 8 && nE.slice(2).every(e => e.ks.length === 1), `${nE.length / 10} s`);
ok('só a frase sussurrada é sussurro', W.filter(f => f.sussurro).length === 1 && W.find(f => f.sussurro).p[0].t === 'Agora'); ok('todas as palavras passam pelo ecrã', P.every(w => ecras.some(e => e.ks?.includes(w.k))), P.filter(w => !ecras.some(e => e.ks?.includes(w.k))).map(w => w.t).join());
const i2 = W.findIndex((f, i) => i && f.p[0].t === 'Eu' && W[i - 1].p[0].t === 'Eu'), a = W[i2 - 1].p[0].k, c = W[i2].p[0].k, ix = ecras.findIndex(e => e.ks?.includes(c)), x = (e, k) => e.pos.find(p => p[0] === k + ':0');
ok('início repetido: a palavra não volta a entrar, parte do sítio onde estava', ix > 0 && Math.abs(x(ecras[ix], c)[1] - x(ecras[ix - 1], a)[1]) < 60, ix > 0 ? `${x(ecras[ix - 1], a)[1].toFixed(0)} → ${x(ecras[ix], c)?.[1].toFixed(0)}` : 'não apareceu');
ok('a fluidez não depende da hora do ecrã', ecras.some(e => e.flu > 0.05), [...new Set(ecras.filter(e => e.flu != null).map(e => e.flu.toFixed(3)))].join(' ')); await b.close();
