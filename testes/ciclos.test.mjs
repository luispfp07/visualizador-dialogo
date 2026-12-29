import { test } from 'node:test';
import assert from 'node:assert/strict';
import { semCiclos } from '../js/analise/modelos.js';
const t = s => semCiclos(s.split(' ').map(word => ({ word }))).map(x => x.word).join(' ');
test('ciclo de uma palavra fica com 4', () => assert.equal(t('hum, hum, hum, hum, hum, hum, hum, sim'), 'hum, hum, hum, hum, sim'));
test('repetição verdadeira fica', () => { assert.equal(t('vais, vais, anda cá! vais, vais, vais!'), 'vais, vais, anda cá! vais, vais, vais!'); assert.equal(t('não, não, não sei'), 'não, não, não sei'); });
test('ciclo de uma frase fica com 1', () => assert.equal(t('Eu estou bem. Eu estou bem. Eu estou bem. Eu estou bem. Fim'), 'Eu estou bem. Fim'));
