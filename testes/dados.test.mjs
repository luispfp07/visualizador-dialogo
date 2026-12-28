import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { lerDialogo, serializar, duracao, ErroDados } from '../js/dados.js';

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), '..');
const ler = p => readFileSync(join(RAIZ, p), 'utf8');

test('Hereditary: 67 frases com id único', () => {
  const d = lerDialogo(ler('exemplos/hereditary.dialogo.json'));
  assert.equal(d.frases.length, 67);
  const ids = d.frases.map(f => f.id);
  assert.equal(new Set(ids).size, 67);
  assert.match(ids[0], /^f\d{3}$/);
});
test('Scarlet de 2 dez (sem sussurro nem ajustes) abre', () => {
  const d = lerDialogo(ler('../../cenas-reais/scarlet.dialogo.json'));
  assert.ok(d.frases.length > 0);
  assert.ok(d.frases.every(f => f.id));
});
test('ids que já existem mantêm-se e não se repetem', () => {
  const d = lerDialogo(JSON.stringify({ formato: 'dialogo-voz', frases: [{ id: 'f002', palavras: [{ texto: 'olá', inicio: 0, fim: 0.5 }] }, { palavras: [{ texto: 'olá', inicio: 0, fim: 0.5 }] }, { palavras: [{ texto: 'olá', inicio: 0, fim: 0.5 }] }] }));
  assert.equal(d.frases[0].id, 'f002');
  assert.equal(new Set(d.frases.map(f => f.id)).size, 3);
});
test('serializar e voltar a ler dá o mesmo', () => {
  const d = lerDialogo(ler('exemplos/hereditary.dialogo.json'));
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
  const d = lerDialogo(ler('exemplos/hereditary.dialogo.json'));
  const fim = Math.max(...d.frases.flatMap(f => f.palavras.map(p => p.fim)));
  assert.equal(duracao(d), fim);
});
test('ficheiro sem nenhuma frase com texto dá erro claro', () => {
  assert.throws(() => lerDialogo(JSON.stringify({ formato: 'dialogo-voz', frases: [{ palavras: [] }] })), e => e instanceof ErroDados && /nenhuma frase com texto/.test(e.message));
});
