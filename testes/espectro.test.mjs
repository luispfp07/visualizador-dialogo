import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fft, stft, istft } from '../js/analise/espectro.js';

test('fft de um seno cai no bin certo e volta igual', () => {
  const n = 64, re = new Float64Array(n), im = new Float64Array(n);
  for (let i = 0; i < n; i++) re[i] = Math.cos(2 * Math.PI * 5 * i / n);
  const orig = Float64Array.from(re);
  fft(re, im);
  assert.ok(Math.abs(re[5] - n / 2) < 1e-9 && Math.abs(re[6]) < 1e-9);
  fft(re, im, true);
  for (let i = 0; i < n; i++) assert.ok(Math.abs(re[i] - orig[i]) < 1e-9);
});

test('stft → istft reconstrói o sinal (como no torch)', () => {
  const L = 20000, x = new Float64Array(L);
  for (let i = 0; i < L; i++) x[i] = Math.sin(i * 0.013) + 0.3 * Math.sin(i * 0.31) + (((i * 7919) % 101) / 101 - 0.5) * 0.2;
  const z = stft(x, 4096, 1024);
  assert.equal(z.nb, 2049);
  const y = istft(z, 4096, 1024, L);
  let m = 0; for (let i = 0; i < L; i++) m = Math.max(m, Math.abs(y[i] - x[i]));
  assert.ok(m < 1e-9, 'erro ' + m);
});

test('normalized=True: energia por quadro igual à do torch (Parseval com 1/sqrt(n))', () => {
  const n = 4096, x = new Float64Array(3 * n).fill(1);
  const z = stft(x, n, 1024);
  const q = 2, dc = z.re[0 * z.nq + q];
  // soma da janela de Hann periódica = n/2; com 1/sqrt(n): sqrt(n)/2
  assert.ok(Math.abs(dc - Math.sqrt(n) / 2) < 1e-6, String(dc));
});
