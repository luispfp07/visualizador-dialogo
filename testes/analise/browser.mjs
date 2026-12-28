// A análise no browser de ponta a ponta (Chromium, isolado, modelos locais).
// Uso: node testes/analise/servidor.mjs &  depois  node testes/analise/browser.mjs VIDEO.webm [vozes]
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { chromium } = require('/opt/node22/lib/node_modules/playwright');
const [video, vozes = '3'] = process.argv.slice(2);
const b = await chromium.launch(); const pg = await b.newPage({ viewport: { width: 1366, height: 768 } });
const erros = []; pg.on('pageerror', e => erros.push(e.message)); pg.on('console', m => { if (process.env.DBG && /DBG|rror|arn/.test(m.text())) console.log('  [consola]', m.text().slice(0,200)); if (m.type() === 'error') erros.push(m.text().slice(0, 300)); });
await pg.goto('http://127.0.0.1:8766/index.html?modelos=local:/models/'); await pg.waitForTimeout(1000);
const ok = (n, c, d = '') => console.log(`${c ? 'ok ' : 'FALHA'} ${n}${d ? ' · ' + d : ''}`);
ok('isolado e com Analisar', await pg.evaluate(() => crossOriginIsolated && !document.querySelector('[data-passo=analisar]').hidden));
await pg.setInputFiles('#f-video', video); await pg.waitForTimeout(800);
ok('só vídeo: continuar leva à análise', (await pg.textContent('#continuar')).includes('análise') && !(await pg.isDisabled('#continuar')));
await pg.click('#continuar'); await pg.waitForTimeout(300);
await pg.selectOption('#an-vozes', vozes);
const t0 = Date.now(); await pg.click('#an-ir');
let ult = '';
for (;;) {
  await pg.waitForTimeout(3000);
  const s = await pg.evaluate(() => ({ passo: __app.passo, etapa: document.getElementById('an-etapa').textContent, erro: document.getElementById('an-erro').hidden ? '' : document.getElementById('an-erro').textContent, desc: document.getElementById('an-descarga').textContent }));
  const linha = `${Math.round((Date.now() - t0) / 1000)} s · ${s.etapa} ${s.desc}`; if (s.etapa !== ult) { console.log(linha); ult = s.etapa; }
  if (s.erro) { ok('análise', false, s.erro); break; }
  if (s.passo === 'corrigir') { ok('análise acabou e abriu a correção', true, `${Math.round((Date.now() - t0) / 1000)} s`); break; }
  if (Date.now() - t0 > 40 * 60000) { ok('análise', false, 'mais de 40 min'); break; }
}
const r = await pg.evaluate(() => __app.dialogo && { frases: __app.dialogo.frases.length, vozes: [...new Set(__app.dialogo.frases.map(f => f.voz))].join(''), texto: __app.dialogo.frases.slice(0, 4).map(f => f.voz + ': ' + f.palavras.map(w => w.texto).join(' ')), tempos: __app.dialogo.origem.tempos_processamento_s });
console.log(JSON.stringify(r, null, 1));
if (process.env.SAIDA) require('node:fs').writeFileSync(process.env.SAIDA, JSON.stringify(await pg.evaluate(() => __app.dialogo)));
ok('sem erros na página', !erros.length, erros.join(' | ').slice(0, 800));
await pg.screenshot({ path: '/tmp/shots/analise-fim.png' });
await b.close();
