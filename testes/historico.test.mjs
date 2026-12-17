import { test } from 'node:test';
import assert from 'node:assert/strict';
import { criarHistorico, guardarLocal, lerLocal } from '../js/historico.js';

test('desfazer e refazer', () => {
  const h = criarHistorico(0);
  h.fazer(1, 'um'); h.fazer(2, 'dois');
  assert.deepEqual(h.desfazer(), { estado: 1, mensagem: 'dois' });
  assert.deepEqual(h.refazer(), { estado: 2, mensagem: 'dois' });
  h.desfazer(); h.fazer(9);
  assert.equal(h.podeRefazer, false, 'uma alteração nova apaga o refazer');
});
test('guarda até 60 passos', () => {
  const h = criarHistorico(0);
  for (let i = 1; i <= 61; i++) h.fazer(i);
  let n = 0; while (h.desfazer()) n++;
  assert.equal(n, 60); assert.equal(h.atual, 1);
});
test('sem IndexedDB (Node) a guarda local falha em silêncio', async () => {
  assert.equal(await guardarLocal('x', {}), false);
  assert.equal(await lerLocal('x'), null);
});
