import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { cenaTeste } from './cena.mjs';
import { lerDialogo, serializar, duracao, ErroDados } from '../js/dados.js';


test('67 frases sem id ficam cada uma com o seu', () => {
  const d = lerDialogo(cenaTeste());
  assert.equal(d.frases.length, 67);
  const ids = d.frases.map(f => f.id);
  assert.equal(new Set(ids).size, 67);
  assert.match(ids[0], /^f\d{3}$/);
});
test('a cena de exemplo que vai com a app abre', () => {
  const d = lerDialogo(readFileSync(new URL('../exemplos/pasteis.dialogo.json', import.meta.url), 'utf8'));
  assert.ok(d.frases.length > 0);
  assert.ok(d.frases.every(f => f.id));
});
test('ids que já existem mantêm-se e não se repetem', () => {
  const d = lerDialogo(JSON.stringify({ formato: 'dialogo-voz', frases: [{ id: 'f002', palavras: [{ texto: 'olá', inicio: 0, fim: 0.5 }] }, { palavras: [{ texto: 'olá', inicio: 0, fim: 0.5 }] }, { palavras: [{ texto: 'olá', inicio: 0, fim: 0.5 }] }] }));
  assert.equal(d.frases[0].id, 'f002');
  assert.equal(new Set(d.frases.map(f => f.id)).size, 3);
});
test('serializar e voltar a ler dá o mesmo', () => {
  const d = lerDialogo(cenaTeste());
  assert.deepEqual(lerDialogo(serializar(d)), d);
});
test('campos desconhecidos mantêm-se', () => {
  const d = lerDialogo(JSON.stringify({ formato: 'dialogo-voz', extra: 1, frases: [{ palavras: [{ texto: 'olá', inicio: 0, fim: 0.5 }], novo: 'x' }] }));
  assert.equal(d.extra, 1); assert.equal(d.frases[0].novo, 'x');
});
test('texto que não é JSON dá erro claro', () => {
  assert.throws(() => lerDialogo('olá'), e => e instanceof ErroDados && /não é um ficheiro de diálogo/.test(e.message));
});
test('JSON sem frases dá erro claro', () => {
  assert.throws(() => lerDialogo('{"a":1}'), e => e instanceof ErroDados);
});
test('duração = fim da última palavra', () => {
  const d = lerDialogo(cenaTeste());
  const fim = Math.max(...d.frases.flatMap(f => f.palavras.map(p => p.fim)));
  assert.equal(duracao(d), fim);
});
test('ficheiro sem nenhuma frase com texto dá erro claro', () => {
  assert.throws(() => lerDialogo(JSON.stringify({ formato: 'dialogo-voz', frases: [{ palavras: [] }] })), e => e instanceof ErroDados && /nenhuma frase com texto/.test(e.message));
});
