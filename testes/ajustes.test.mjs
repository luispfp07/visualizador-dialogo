import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ORIGEM, resolver, definir, repor, origemDe } from '../js/ajustes.js';

const fA = { id: 'f001', voz: 'A' }, fB = { id: 'f002', voz: 'B' };

test('sem ajustes = valores de origem', () => {
  assert.deepEqual(resolver(undefined, fA), ORIGEM);
  assert.deepEqual(resolver({}, fA), ORIGEM);
});
test('herança cena → voz → frase', () => {
  let a = definir({}, 'cena', null, 'intensidade', 1.4);
  a = definir(a, 'voz', 'B', 'intensidade', 0.8);
  assert.equal(resolver(a, fA).intensidade, 1.4);
  assert.equal(resolver(a, fB).intensidade, 0.8);
  a = definir(a, 'frase', 'f002', 'intensidade', 2);
  assert.equal(resolver(a, fB).intensidade, 2);
  assert.equal(origemDe(a, fB, 'intensidade'), 'frase');
  a = repor(a, 'frase', 'f002', 'intensidade');
  assert.equal(resolver(a, fB).intensidade, 0.8);
  assert.equal(origemDe(a, fB, 'intensidade'), 'voz');
  assert.equal(origemDe(a, fA, 'intensidade'), 'cena');
  assert.equal(origemDe(a, fA, 'ritmo'), 'origem');
});
test('fluidez limitada a 0–0,2', () => {
  assert.equal(resolver(definir({}, 'cena', null, 'fluidez', 0.5), fA).fluidez, 0.2);
  assert.equal(resolver(definir({}, 'cena', null, 'fluidez', -1), fA).fluidez, 0);
});
test('multiplicadores limitados a 0–2 e efeitos a 0–1', () => {
  assert.equal(resolver(definir({}, 'cena', null, 'ritmo', 5), fA).ritmo, 2);
  assert.equal(resolver(definir({}, 'cena', null, 'efeitos.massa', 3), fA).efeitos.massa, 1);
});
test('um efeito de frase não apaga os outros herdados', () => {
  let a = definir({}, 'voz', 'A', 'efeitos.letra', 0.3);
  a = definir(a, 'frase', 'f001', 'efeitos.massa', 0);
  const r = resolver(a, fA);
  assert.equal(r.efeitos.massa, 0); assert.equal(r.efeitos.letra, 0.3); assert.equal(r.efeitos.anafora, 1);
});
test('definir não altera o objeto original', () => {
  const a = {}; definir(a, 'cena', null, 'ritmo', 1.2); assert.deepEqual(a, {});
});
test('repor sem chave limpa o nível inteiro', () => {
  let a = definir({}, 'voz', 'A', 'ritmo', 0.5); a = definir(a, 'voz', 'A', 'melodia', 0.5);
  a = repor(a, 'voz', 'A');
  assert.deepEqual(resolver(a, fA), ORIGEM);
});

test('fonte: a da voz ganha à da cena, automática numa voz ganha à cena, e uma desconhecida conta como automática', () => {
  let a = definir({}, 'cena', null, 'fonte', 'maquina'); a = definir(a, 'voz', 'A', 'fonte', 'mao'); a = definir(a, 'voz', 'B', 'fonte', null);
  assert.deepEqual(['A', 'B', 'C'].map(voz => resolver(a, { id: 'f1', voz }).fonte), ['mao', null, 'maquina']);
  assert.equal(resolver({ cena: { fonte: 'comic-sans' } }, { id: 'f1', voz: 'A' }).fonte, null);
});
