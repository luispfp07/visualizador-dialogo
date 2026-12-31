import { test } from 'node:test';
import assert from 'node:assert/strict';
import { trocos, corpo } from '../js/forma.js';

test('letras seguidas com os mesmos eixos ficam juntas', () => {
  assert.deepEqual(trocos('não', ['a', 'a', 'a']), [{ txt: 'não', fvs: 'a' }]);
  assert.deepEqual(trocos('nãão', ['a', 'b', 'b', 'a']), [{ txt: 'n', fvs: 'a' }, { txt: 'ãã', fvs: 'b' }, { txt: 'o', fvs: 'a' }]);
});
test('o texto nunca se perde, mesmo com menos formas do que letras', () => {
  assert.equal(trocos('Então?!', ['a', 'b']).map(t => t.txt).join(''), 'Então?!'); assert.deepEqual(trocos('', []), []);
});
test('um sussurro lê-se e um grito cabe', () => { assert.equal(corpo(0), 0.84); assert.equal(corpo(1), 1.2); assert.equal(corpo(9), 1.2); });
