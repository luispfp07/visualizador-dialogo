// As fontes que vão com a app: têm as letras do português, inglês, espanhol e francês, e os eixos que o motor usa.
// Lê o .woff2 diretamente, sem precisar de ferramentas de fontes instaladas.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { brotliDecompressSync } from 'node:zlib';
import { FONTES, cssDasFontes, fontesDaCena, hasteDe } from '../js/fontes.js';

const TAGS = 'cmap head hhea hmtx maxp name OS/2 post cvt  fpgm glyf loca prep CFF  VORG EBDT EBLC gasp hdmx kern LTSH PCLT VDMX vhea vmtx BASE GDEF GPOS GSUB EBSC JSTF MATH CBDT CBLC COLR CPAL SVG  sbix acnt avar bdat bloc bsln cvar fdsc feat fmtx fvar gvar hsty just lcar mort morx opbd prop trak Zapf Silf Glat Gloc Feat Sill'.match(/.{4} ?/g).map(x => x.slice(0, 4));
function tabelas(b) {
  assert.equal(b.toString('latin1', 0, 4), 'wOF2'); const n = b.readUInt16BE(12), tam = b.readUInt32BE(20); let p = 48, o = 0; const ts = [];
  const num = () => { let v = 0; for (;;) { const x = b[p++]; v = v * 128 + (x & 127); if (!(x & 128)) return v; } };
  for (let i = 0; i < n; i++) { const f = b[p++]; let tag = TAGS[f & 63]; if ((f & 63) === 63) { tag = b.toString('latin1', p, p + 4); p += 4; } const orig = num(), v = f >> 6, transf = /glyf|loca/.test(tag) ? v !== 3 : v !== 0, len = transf ? num() : orig; ts.push([tag, o, len]); o += len; }
  const d = brotliDecompressSync(b.subarray(p, p + tam)); return Object.fromEntries(ts.map(([t, a, l]) => [t, d.subarray(a, a + l)]));
}
function letras(c) {
  const r = new Set();
  for (let i = 0; i < c.readUInt16BE(2); i++) {
    const o = c.readUInt32BE(4 + i * 8 + 4), f = c.readUInt16BE(o);
    if (f === 12) for (let g = 0; g < c.readUInt32BE(o + 12); g++) for (let x = c.readUInt32BE(o + 16 + g * 12); x <= c.readUInt32BE(o + 20 + g * 12); x++) r.add(x);
    if (f === 4) { const n = c.readUInt16BE(o + 6) / 2; for (let s = 0; s < n; s++) { const fim = c.readUInt16BE(o + 14 + s * 2), ini = c.readUInt16BE(o + 16 + n * 2 + s * 2), dl = c.readUInt16BE(o + 16 + n * 4 + s * 2), ro = c.readUInt16BE(o + 16 + n * 6 + s * 2); for (let x = ini; x <= fim && x < 0xFFFF; x++) { const g = ro ? c.readUInt16BE(o + 16 + n * 6 + s * 2 + ro + (x - ini) * 2) : (x + dl) & 0xFFFF; if (g) r.add(x); } } }
  }
  return r;
}
const eixos = f => { const a = f.readUInt16BE(4), n = f.readUInt16BE(8), t = f.readUInt16BE(10); return Object.fromEntries(Array.from({ length: n }, (_, i) => { const o = a + i * t; return [f.toString('latin1', o, o + 4), [f.readInt32BE(o + 4) / 65536, f.readInt32BE(o + 12) / 65536]]; })); };
const PRECISAS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789ÀÁÂÃÇÉÊÍÓÔÕÚÜÑàáâãçéêíóôõúüñèëîïûùœŒ.,;:?!…-–—“”‘’«»()¿¡%&';
const COMUNS = { wght: [100, 900], wdth: [50, 150], GRAD: [-50, 100], slnt: [-13, 0], opsz: [8, 144], ANGL: [0, 100], ROND: [0, 100], WOBL: [0, 35] };
const SO_DITO = { wght: [140, 1000], wdth: [25, 151], YTUC: [528, 760], YTLC: [416, 570], XOPQ: [40, 175], YOPQ: [50, 79] };

for (const [nome, precisa] of [['Dito-sub.woff2', { ...COMUNS, ...SO_DITO }], ['DitoSerif-sub.woff2', COMUNS], ...Object.values(FONTES).filter(f => f.derivada).map(f => [f.ficheiro.slice(7), { wght: [400, 670], wdth: [62, 150], YTUC: [528, 760], YTLC: [416, 570], slnt: [-13, 0], ANGL: [0, 100], ROND: [0, 100], WOBL: [0, 35] }])]) test(`${nome}: letras e eixos`, () => {
  const t = tabelas(readFileSync(new URL('../fontes/' + nome, import.meta.url))), l = letras(t.cmap), e = eixos(t.fvar);
  assert.deepEqual([...PRECISAS].filter(c => !l.has(c.codePointAt(0))), [], 'faltam letras');
  for (const [k, [a, b]] of Object.entries(precisa)) { assert.ok(e[k], 'falta o eixo ' + k); assert.ok(e[k][0] <= a && e[k][1] >= b, `${k} vai de ${e[k]} e o motor pede ${a} a ${b}`); }
});

test('cada derivada tem a amostra, a licença e a regra no CSS', () => {
  const css = readFileSync(new URL('../css/fontes.css', import.meta.url), 'utf8');
  for (const f of Object.values(FONTES).filter(x => x.derivada)) {
    assert.ok(css.includes(`font-family:${f.familia}`) && css.includes(`font-family:"${f.amostra}"`), f.nome);
    const k = f.ficheiro.slice(11, -6); readFileSync(new URL(`../fontes/amostra-${k}.woff2`, import.meta.url)); assert.match(readFileSync(new URL(`../fontes/OFL-Dito${k}.txt`, import.meta.url), 'utf8'), /^Dito .*derivad[\s\S]*Copyright[\s\S]*SIL OPEN FONT LICENSE/);
  }
});
test('fontes da cena: as automáticas e as escolhidas em qualquer nível; o que não existe não conta', () => {
  assert.deepEqual(fontesDaCena({}), ['dito', 'serif']);
  assert.deepEqual(fontesDaCena({ ajustes: { cena: { fonte: 'maquina' }, vozes: { A: { fonte: 'mao' }, B: { fonte: 'inventada' } }, frases: { f1: { fonte: null } } } }), ['dito', 'serif', 'maquina', 'mao']);
});
test('só vão para a imagem as fontes que lá aparecem', () => assert.equal(cssDasFontes({ dito: 'd;', serif: 's;', maquina: 'm;' }, '<i style="font-family:&quot;Dito Máquina&quot;">'), 'd;m;'));
test('haste: interpola entre pesos e fica nos extremos', () => { assert.equal(hasteDe('maquina', 100), .042); assert.equal(hasteDe('maquina', 1000), .158); assert.ok(Math.abs(hasteDe('maquina', 311.5) - .0685) < 1e-9); });
