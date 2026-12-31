import { test } from 'node:test';
import assert from 'node:assert/strict';
import { descrever, efeitos, rodape } from '../js/leitura.js';
import { legendaEm, linhasLegenda } from '../js/legenda.js';
import { lerDialogo } from '../js/dados.js';
import { cenaTeste } from './cena.mjs';

const nada = { wght: 0, wdth: 0, YTLC: 0, XOPQ: 0, YOPQ: 0, slnt: 0, ANGL: 0, ROND: 0, WOBL: 0 };
const base = { texto: 'olá', forca: 0.5, ritmo: 0.5, mistura: { neutro: 1 }, tom: 0, segura: null, sussurro: 0, maiusculas: false, serif: false, fonte: 'dito', dif: { forca: nada, ritmo: nada, emocao: nada }, tamanho: { forca: 1, ritmo: 1, emocao: 1 }, desvio: 0, estreitada: 0, voz: 'A', modo: null, eixos: { wght: 430, wdth: 100 } };
test('uma palavra dita de forma normal não inventa efeitos', () => {
  assert.deepEqual(descrever(base).map(x => x.faz), ['peso normal', 'largura normal', 'forma normal', 'fica na linha']);
});
test('os efeitos vêm do mais forte para o mais fraco, e só os que se notam', () => {
  assert.deepEqual(efeitos({ ...nada, wght: 300, ANGL: 30, wdth: 2 }), ['mais pesada', 'com cantos']);
});
test('a Dito Serif não diz efeitos de eixos que não tem', () => {
  assert.deepEqual(efeitos({ ...nada, XOPQ: 60, YTLC: -80 }, 'serif'), []); assert.deepEqual(efeitos({ ...nada, XOPQ: 60, YTLC: -80 }, 'mao'), ['mais baixa']); assert.equal(efeitos({ ...nada, XOPQ: 60, YTLC: -80 }).length, 2);
});
test('sem tom medido, di-lo em vez de adivinhar', () => { const t = descrever({ ...base, tom: null })[3]; assert.equal(t.medida, 'sem medida'); assert.equal(t.nivel, null); });
test('legenda: uma linha se couber, senão duas equilibradas; nenhuma palavra se perde', () => {
  assert.deepEqual(linhasLegenda('Olá.'), ['Olá.']); assert.deepEqual(linhasLegenda('  '), []);
  const t = 'Não atendeste o telefone, e eu fiquei aqui à espera até às três da manhã', l = linhasLegenda(t); assert.equal(l.length, 2); assert.equal(l.join(' '), t); assert.ok(l.every(x => x.length <= 42));
});
test('legenda: a fala certa em cada instante, e nada no silêncio', () => {
  const d = lerDialogo(cenaTeste()), f = d.frases[27]; assert.equal(legendaEm(d, f.inicio + 0.05), 'Eu sou tua irmã!'); assert.equal(legendaEm(d, 0.1), '');
});
test('porquê: o tamanho vem da letra composta, não da força medida', () => {
  const f = x => descrever({ ...base, forca: 0.95, ...x })[0].faz;
  assert.equal(f({}), 'sem diferença à vista'); assert.equal(f({ tamanho: { forca: 1.4 } }), 'maior'); assert.equal(f({ tamanho: { forca: 0.8 } }), 'mais pequena');
});
test('porquê: o tom só sobe se a letra subir', () => { assert.equal(descrever({ ...base, tom: 5 })[3].faz, 'fica na linha'); assert.equal(descrever({ ...base, tom: 5, desvio: 0.06 })[3].faz, 'sobe na linha'); });
test('porquê: uma palavra apertada para caber na linha di-lo', () => {
  assert.match(rodape({ ...base, estreitada: 40, eixos: { wght: 700, wdth: 60 } })[1], /largura 60: estreitada para caber/); assert.doesNotMatch(rodape(base)[1], /estreitada/);
});
test('porquê: diz de onde vem a Dito Serif', () => assert.equal(rodape({ ...base, serif: true, fonte: 'serif', modo: { estilo: 'expressiva', inclina: 5 } })[0], 'Dito Serif inclinada: a voz A costuma variar muito e falar depressa.'));
test('legenda: duas vozes ao mesmo tempo ficam as duas, uma por linha', () => {
  const p = (texto, inicio, fim) => ({ texto, inicio, fim }), d = { frases: [{ voz: 'A', inicio: 1, fim: 3, palavras: [p('Um', 1, 1.5), p('bocadinho?!', 1.5, 3)] }, { voz: 'B', inicio: 2, fim: 4, palavras: [p('Desculpa.', 2, 4)] }] };
  assert.deepEqual(linhasLegenda(legendaEm(d, 2.5)), ['– Um bocadinho?!', '– Desculpa.']); assert.equal(legendaEm(d, 1.5), 'Um bocadinho?!'); assert.equal(legendaEm(d, 3.1), 'Desculpa.');
});
test('porquê: uma fonte escolhida à mão diz-se escolhida', () => assert.equal(rodape({ ...base, serif: true, fonte: 'maquina', escolhida: true, modo: { estilo: 'expressiva', inclina: 0 } })[0], 'Dito Máquina, escolhida por ti.'));
