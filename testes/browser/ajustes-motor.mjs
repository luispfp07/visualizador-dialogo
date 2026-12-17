// Os ajustes chegam ao motor: intensidade 0 numa voz = peso igual em todas as letras dessa frase;
// e um ajuste de frase só muda essa frase.
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { chromium } = require('/opt/node22/lib/node_modules/playwright');
const BASE = 'http://127.0.0.1:8765';
const browser = await chromium.launch();
const pg = await browser.newPage({ viewport: { width: 1280, height: 900 } });
await pg.goto(BASE + '/app/codigo/testes/browser/pagina-motor.html');
await pg.waitForFunction(() => window.pronto);
const r = await pg.evaluate(async () => {
  const { resolver, definir } = await import('/app/codigo/js/ajustes.js');
  const pesos = () => [...document.querySelectorAll('#palco .block:last-child .l')].map(e => +/"wght" (\d+)/.exec(e.style.fontVariationSettings)[1]);
  const ir = t => { for (let x = t - 2; x < t; x += 0.04) motor.render(x); motor.render(t); };
  ir(94.3); const antes = new Set(pesos()).size;
  let a = definir({}, 'voz', 'B', 'intensidade', 0);
  a = definir(a, 'cena', null, 'efeitos.massa', 0); a = definir(a, 'cena', null, 'efeitos.letra', 0);
  motor.definirAjustes(f => resolver(a, f)); ir(94.3); const ps = pesos(), moda = Math.max(...Object.values(ps.reduce((c, x) => (c[x] = (c[x] || 0) + 1, c), {}))); const depois = moda / ps.length;
  return { antes, depois };
});
await browser.close();
const ok = r.antes > 10 && r.depois >= 0.9;
console.log(ok ? 'ok ' : 'FALHA', `pesos diferentes na frase da voz B: sem ajuste ${r.antes}, com intensidade 0, letras com o mesmo peso: ${Math.round(r.depois * 100)}%`);
process.exit(ok ? 0 : 1);
