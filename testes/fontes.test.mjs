import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readdirSync, readFileSync, statSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), '..');
const PROJ = join(RAIZ, '..', '..');
const ORIG = { 'Dito-sub.woff2': join(PROJ, 'fonte/dito/Dito-VF.woff2'), 'DitoSerif-sub.woff2': join(PROJ, 'fonte/dito/DitoSerif-VF.woff2') };

function info(f) {
  const py = `import json,sys\nfrom fontTools.ttLib import TTFont\nf=TTFont(sys.argv[1])\nprint(json.dumps({'cmap':sorted(f.getBestCmap().keys()),'eixos':[[a.axisTag,a.minValue,a.defaultValue,a.maxValue] for a in f['fvar'].axes]}))`;
  return JSON.parse(execFileSync('python3', ['-c', py, f], { maxBuffer: 1 << 26 }).toString());
}
const OBRIG = [[0x20, 0x7e], [0xa0, 0xff], [0x152, 0x153], [0x2013, 0x2014], [0x2018, 0x201e], [0x2026, 0x2026]];
const textoCenas = readdirSync(join(PROJ, 'cenas-reais')).filter(f => f.endsWith('.json'))
  .map(f => JSON.parse(readFileSync(join(PROJ, 'cenas-reais', f), 'utf8')))
  .flatMap(d => (d.frases || []).flatMap(fr => (fr.palavras || []).map(p => p.texto))).join('');

for (const [nome, orig] of Object.entries(ORIG)) {
  test(`fonte reduzida ${nome}`, () => {
    const f = join(RAIZ, 'fontes', nome);
    assert.ok(existsSync(f), 'falta ' + nome);
    const a = info(f), o = info(orig), cm = new Set(a.cmap);
    for (const [i, j] of OBRIG) for (let c = i; c <= j; c++) if (o.cmap.includes(c)) assert.ok(cm.has(c), `falta U+${c.toString(16)}`);
    for (const ch of new Set(textoCenas)) { const c = ch.codePointAt(0); if (o.cmap.includes(c)) assert.ok(cm.has(c), `falta "${ch}" das cenas`); }
    assert.deepEqual(a.eixos, o.eixos);
    // o peso está nas variações (12 eixos), não nos glifos: o subset só tira o que não se usa (decisão 17 dez, ver LEIA-ME)
    assert.ok(statSync(f).size < statSync(orig).size, `tamanho ${statSync(f).size} >= ${statSync(orig).size}`);
  });
}
