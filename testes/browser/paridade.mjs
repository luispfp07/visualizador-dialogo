// Regressão do motor: mesma cena, mesmos tempos, diferença de 0 píxeis contra as imagens de referência.
// Até 28 dez a referência era a demo v40; o motor mudou de propósito nesse dia (receitas de emoção, hierarquia,
// linhas que não se tocam) e a referência passou a ser o próprio motor de 28 dez (motor_*.png).
// Uso: node testes/browser/paridade.mjs [--referencia]   (--referencia volta a tirar as imagens do motor atual)   (servidor: http-server na raiz de project-files, porta 8765)
import { createRequire } from 'node:module';
import { mkdirSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
const require = createRequire(import.meta.url);
const { chromium } = require('/opt/node22/lib/node_modules/playwright');
const { PNG } = require('/tmp/pngtools/node_modules/pngjs');
const pixelmatch = require('/tmp/pngtools/node_modules/pixelmatch');

const BASE = 'http://127.0.0.1:8765';
const TEMPOS = [14.9, 38.5, 50.2, 53.7, 61.2, 67.4, 70.6, 94.3, 118.4, 128.3, 184.7, 187.3, 196.1];
const DIR = new URL('./referencia/', import.meta.url).pathname; mkdirSync(DIR, { recursive: true });
const passos = t => { const r = []; for (let x = Math.max(0, t - 2); x < t - 1e-6; x += 0.04) r.push(+x.toFixed(3)); r.push(t); return r; };

const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: 1 });

async function referencia() {
  const pg = await ctx.newPage();
  await pg.goto(BASE + '/expressividade/demo-v40/vozes_v40.html');
  await pg.waitForTimeout(1500);
  await pg.click('#cenasBox button');
  await pg.waitForTimeout(300);
  await pg.click('#play');
  await pg.evaluate(() => { window.__exp.EXP.busy = true; });
  for (const t of TEMPOS) {
    await pg.evaluate(ts => { const s = document.getElementById('scrub'); for (const x of ts) { s.value = x; s.dispatchEvent(new Event('input')); } }, passos(t));
    await pg.locator('.stage').first().screenshot({ path: DIR + `v40_${t}.png` });
  }
  await pg.close();
}

async function referenciaMotor() { await novo('originais', true); }
async function novo(fontes, gravar = false) {
  const pg = await ctx.newPage();
  const erros = []; pg.on('pageerror', e => erros.push(e.message));
  await pg.goto(BASE + `/app/codigo/testes/browser/pagina-motor.html?fontes=${fontes}`);
  await pg.waitForFunction(() => window.pronto, null, { timeout: 20000 }).catch(() => {});
  if (erros.length) throw new Error('erros na página: ' + erros.join(' | '));
  const res = [];
  for (const t of TEMPOS) {
    await pg.evaluate(ts => { for (const x of ts) window.motor.render(x); }, passos(t));
    const f = gravar ? DIR + `motor_${t}.png` : `/tmp/motor_${fontes}_${t}.png`;
    await pg.locator('#palco').screenshot({ path: f });
    if (gravar) continue;
    const a = PNG.sync.read(readFileSync(DIR + `motor_${t}.png`)), b = PNG.sync.read(readFileSync(f));
    if (a.width !== b.width || a.height !== b.height) { res.push([t, `tamanho ${b.width}×${b.height} ≠ ${a.width}×${a.height}`]); continue; }
    const d = new PNG({ width: a.width, height: a.height });
    const n = pixelmatch(a.data, b.data, d.data, a.width, a.height, { threshold: 0 });
    if (n) writeFileSync(`/tmp/dif_${fontes}_${t}.png`, PNG.sync.write(d));
    res.push([t, n]);
  }
  await pg.close();
  return res;
}

if (process.argv.includes('--v40')) await referencia(); // imagens da v40, só para comparar à mão
if (process.argv.includes('--referencia') || !existsSync(DIR + `motor_${TEMPOS[0]}.png`)) await referenciaMotor();
let falhou = false;
for (const fontes of ['originais', 'reduzidas']) {
  const r = await novo(fontes);
  for (const [t, n] of r) { const ok = n === 0; if (!ok) falhou = true; console.log(`${ok ? 'ok ' : 'FALHA'} ${fontes} t=${t}s: ${n} px diferentes`); }
}
await browser.close();
process.exit(falhou ? 1 : 0);
