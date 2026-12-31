import test from 'node:test';
import assert from 'node:assert/strict';
import { destacar } from '../js/motor/mistura.js';

const perto = (a, b) => assert.ok(Math.abs(a - b) < 0.005, `${a} ≠ ${b}`);

test('entre medo e tristeza, a mais forte pesa mais e a soma não muda', () => {
  const a = destacar({ medo: 0.6, tristeza: 0.4 }), b = destacar({ tristeza: 0.6, medo: 0.4 });
  perto(a.medo, 0.884); perto(a.tristeza, 0.116); perto(b.tristeza, 0.884);
  const c = destacar({ medo: 0.4, tristeza: 0.2, raiva: 0.4 });
  perto(c.medo + c.tristeza, 0.6); assert.equal(c.raiva, 0.4);
  perto(destacar({ medo: 0.5, tristeza: 0.5 }).medo, 0.5);
});

test('emoções puras e as outras misturas ficam como estavam', () => {
  for (const m of [{ medo: 1 }, { tristeza: 1 }, { medo: 0.6, raiva: 0.4 }, { tristeza: 0.7, neutro: 0.3 }]) assert.equal(destacar(m), m);
});
