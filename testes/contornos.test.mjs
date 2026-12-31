import { test } from 'node:test';
import assert from 'node:assert/strict';
import { inflateSync } from 'node:zlib';
globalThis.matchMedia ??= () => ({ matches: false });
const { emPdf, emSvg, lerCaminho, lerEixos, mover, svg } = await import('../js/exportar/contornos.js');
const { pdfDeContornos } = await import('../js/exportar/cartaz.js');
const { nomeDaFrase } = await import('../js/exportar/vetores.js');

const quadrado = { w: 200, h: 100, titulo: 'a < b & "c"', fundo: '#ffffff', grupos: [{ nome: 'x', formas: [{ cor: '#ff0000', d: [['M', 0, 0], ['Q', 30, 0, 30, 30], ['L', 0, 30], ['Z']] }] }] };
test('contornos: lê o caminho do HarfBuzz, vira o y e aplica a matriz', () => {
  assert.deepEqual(lerCaminho('M10,20L30,-40Q1,2,3,4Z', 0.5), [['M', 5, -10], ['L', 15, 20], ['Q', 0.5, -1, 1.5, -2], ['Z']]);
  assert.deepEqual(mover([['M', 1, 2], ['Z']], [2, 0, 0, 3, 10, 20]), [['M', 12, 26], ['Z']]);
  assert.deepEqual(lerEixos('"wght" 700,"slnt" -7.5'), [['wght', 700], ['slnt', -7.5]]);
  assert.equal(emSvg([['M', 1.234567, -2], ['Q', 1, 2, 3, 4], ['Z']]), 'M1.23 -2Q1 2 3 4Z');
});
test('svg: o texto da cena não estraga o ficheiro', () => { const s = svg(quadrado, ['297mm', '420mm']); assert.match(s, /<title>a &lt; b &amp; &quot;c&quot;<\/title>/); assert.match(s, /width="297mm" height="420mm" viewBox="0 0 200 100"/); });
test('pdf: as curvas passam a cúbicas e o índice aponta para o sítio certo de cada objeto', async () => {
  assert.match(emPdf(quadrado, 1), /1 0 0 rg\n0 0 m\n20 0 30 10 30 30 c\n0 30 l\nh\nf/);
  const b = Buffer.from(await (await pdfDeContornos(quadrado)).arrayBuffer()), s = b.toString('latin1'), x = +s.match(/startxref\n(\d+)/)[1];
  assert.equal(s.slice(x, x + 4), 'xref'); [...s.slice(x).matchAll(/(\d{10}) 00000 n/g)].forEach((m, i) => assert.ok(s.startsWith(`${i + 1} 0 obj`, +m[1])));
  const i = s.indexOf('stream\n') + 7; assert.match(inflateSync(b.subarray(i, i + +s.match(/Length (\d+)/)[1])).toString(), / rg\n/);
});
test('vetores: nomes de ficheiro sem acentos, pela ordem das falas', () => {
  assert.equal(nomeDaFrase(2, 8, 'A', 'São TRÊS da manhã!'), '03_A_sao-tres-da-manha.svg'); assert.equal(nomeDaFrase(4, 120, 'B', '…'), '005_B.svg');
});
