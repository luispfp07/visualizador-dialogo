import { test } from 'node:test';
import assert from 'node:assert/strict';
import { reamostrar } from '../js/analise/reamostrar.js';

test('44,1 → 16 kHz: um seno de 1 kHz continua com 1 kHz e a mesma amplitude', () => {
  const x = new Float32Array(44100); for (let i = 0; i < x.length; i++) x[i] = Math.sin(2 * Math.PI * 1000 * i / 44100);
  const y = reamostrar(x, 44100, 16000);
  assert.equal(y.length, 16000);
  let e = 0; for (let i = 1000; i < 15000; i++) e = Math.max(e, Math.abs(y[i] - Math.sin(2 * Math.PI * 1000 * i / 16000)));
  assert.ok(e < 0.01, 'erro ' + e);
});
test('44,1 → 16 kHz: 12 kHz (acima de 8 kHz) é cortado', () => {
  const x = new Float32Array(44100); for (let i = 0; i < x.length; i++) x[i] = Math.sin(2 * Math.PI * 12000 * i / 44100);
  const y = reamostrar(x, 44100, 16000);
  let m = 0; for (let i = 1000; i < 15000; i++) m = Math.max(m, Math.abs(y[i]));
  assert.ok(m < 0.01, 'resto ' + m);
});
