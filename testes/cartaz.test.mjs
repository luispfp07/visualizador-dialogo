import { test } from 'node:test';
import assert from 'node:assert/strict';
globalThis.matchMedia ??= () => ({ matches: false });
const { arrumar, colocar, pdfDeImagem } = await import('../js/exportar/cartaz.js');

const itens = n => Array.from({ length: n }, (_, i) => ({ w: 150 + (i * 67) % 200, h: 40 + (i * 31) % 160, pausa: 16 + (i * 13) % 70 }));
test('cartaz: todas as falas entram, por ordem, e nenhuma coluna passa da folha', () => {
  for (const n of [1, 2, 8, 30, 67, 200]) {
    const it = itens(n), L = 3000, A = 4200, r = arrumar(it, L, A, { rotulo: 60, entre: 150 });
    assert.deepEqual(r.colunas.flat(), it.map((_, i) => i), `${n} falas`);
    for (const c of r.colunas) assert.ok(c.reduce((a, i, j) => a + 60 + it[i].h * r.k + (i ? it[i].pausa * r.k : 0), 0) <= A + 1, `${n} falas: coluna alta de mais`);
    assert.ok(Math.max(...it.map(i => i.w)) * r.k <= r.larg + 1, `${n} falas: larga de mais`);
  }
});
test('pdf: o índice aponta para o sítio certo de cada objeto', async () => {
  const b = Buffer.from(await pdfDeImagem(Uint8Array.of(0xFF, 0xD8, 1, 2, 3, 0xFF, 0xD9), 10, 14).arrayBuffer()), s = b.toString('latin1'), x = +s.match(/startxref\n(\d+)/)[1];
  assert.equal(s.slice(x, x + 4), 'xref'); [...s.slice(x).matchAll(/(\d{10}) 00000 n/g)].forEach((m, i) => assert.ok(s.startsWith(`${i + 1} 0 obj`, +m[1])));
});
test('cartaz: o mesmo silêncio mede o mesmo em qualquer coluna, mesmo na mudança de coluna, e nada sai da folha', () => {
  for (const n of [2, 8, 30, 67]) {
    const it = itens(n), A = 4200, ar = arrumar(it, 3000, A, { rotulo: 60, entre: 150 }), o = colocar(ar, it, A, 60); let passo = null;
    it.forEach((x, i) => { if (!i) return; const cima = o[i].coluna === o[i - 1].coluna ? o[i - 1].y + it[i - 1].h * ar.k : 0, p = (o[i].rotulo - cima) / x.pausa; passo ??= p; assert.ok(Math.abs(p - passo) < 1e-6, `${n} falas, fala ${i}`); });
    o.forEach((x, i) => assert.ok(x.y + it[i].h * ar.k <= A + 1));
  }
});
test('cartaz: uma fala partida por um momento leva um só rótulo', () => {
  const it = itens(4).map((x, i) => ({ ...x, segue: i === 1 || i === 2 })), ar = arrumar(it, 3000, 8000, { rotulo: 60, maxCol: 1 });
  assert.deepEqual(colocar(ar, it, 8000, 60).map(x => x.rotulo != null), [true, false, false, true]);
});
