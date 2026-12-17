import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { lerDialogo } from '../js/dados.js';
import { definir, resolver } from '../js/ajustes.js';
import * as C from '../js/correcoes.js';

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), '..');
const H = () => lerDialogo(readFileSync(join(RAIZ, 'exemplos/hereditary.dialogo.json'), 'utf8'));
const texto = f => f.palavras.map(p => p.texto).join(' ');

test('reescrever uma palavra; várias palavras dividem o tempo', () => {
  const d = H(), f = d.frases[27];
  const a = C.reescreverPalavra(d, f.id, 3, 'mum!');
  assert.equal(texto(a.frases[27]), 'I am your mum!');
  const b = C.reescreverPalavra(d, f.id, 0, 'Look I');
  const ws = b.frases[27].palavras;
  assert.equal(ws.length, 5);
  assert.equal(ws[0].inicio, f.palavras[0].inicio); assert.equal(ws[1].fim, f.palavras[0].fim);
  assert.equal(texto(d.frases[27]), 'I am your mother!', 'o original não muda');
});
test('apagar a única palavra apaga a frase', () => {
  const d = H(), f = d.frases.find(x => x.palavras.length === 1);
  assert.equal(C.apagarPalavra(d, f.id, 0).frases.length, d.frases.length - 1);
});
test('voz, emoção com mistura (peso limitado a 10–50%) e momento', () => {
  const d = H(), id = d.frases[24].id;
  assert.equal(C.mudarVoz(d, id, 'C').frases[24].voz, 'C');
  assert.deepEqual(C.mudarEmocao(d, id, 'medo', 'surpresa', 0.8).frases[24].emocao_mistura, { medo: 0.5, surpresa: 0.5 });
  assert.deepEqual(C.mudarEmocao(d, id, 'medo').frases[24].emocao_mistura, { medo: 1 });
  const m = C.marcarMomento(d, id, 'calmo').frases[24];
  assert.equal(m.momento_tipo, 'calmo'); assert.ok(m.palavras.every(w => w.momento));
});
test('juntar: a frase que fica mantém o id e o seu ajuste; herda o da absorvida se não tiver', () => {
  let d = H(); const a = d.frases[1].id, b = d.frases[2].id;
  d.ajustes = definir({}, 'frase', b, 'ritmo', 0.4);
  const j = C.juntarComAnterior(d, b);
  assert.equal(j.frases.length, d.frases.length - 1);
  assert.equal(j.frases[1].id, a);
  assert.equal(resolver(j.ajustes, j.frases[1]).ritmo, 0.4);
  assert.equal(j.ajustes.frases[b], undefined);
  d.ajustes = definir(d.ajustes, 'frase', a, 'ritmo', 1.5);
  assert.equal(resolver(C.juntarComAnterior(d, b).ajustes, { id: a, voz: 'A' }).ritmo, 1.5);
});
test('cortar: a frase nova tem id novo e herda o ajuste', () => {
  let d = H(); const f = d.frases[27];
  d.ajustes = definir({}, 'frase', f.id, 'emocao', 0);
  const c = C.cortarFrase(d, f.id, 2);
  assert.equal(c.frases.length, d.frases.length + 1);
  assert.equal(texto(c.frases[27]), 'I am'); assert.equal(texto(c.frases[28]), 'your mother!');
  assert.notEqual(c.frases[28].id, f.id);
  assert.equal(new Set(c.frases.map(x => x.id)).size, c.frases.length);
  assert.equal(resolver(c.ajustes, c.frases[28]).emocao, 0);
  assert.equal(c.frases[28].inicio, f.palavras[2].inicio);
});
test('momento numa palavra isola-a numa frase própria', () => {
  const d = H(), f = d.frases[24]; // Just fucking say it.
  const c = C.momentoNaPalavra(d, f.id, 1, 'forte');
  assert.deepEqual(c.frases.slice(24, 27).map(texto), ['Just', 'fucking', 'say it.']);
  assert.ok(c.frases[25].momento && c.frases[25].momento_tipo === 'forte');
  assert.equal(new Set(c.frases.map(x => x.id)).size, c.frases.length);
});
test('dúvidas: da menor confiança para a maior', () => {
  const ds = C.duvidas(H());
  assert.ok(ds.length > 0);
  for (let i = 1; i < ds.length; i++) assert.ok(ds[i].confianca >= ds[i - 1].confianca);
  console.log('dúvidas na Hereditary:', ds.length, ds.slice(0, 4).map(x => x.tipo + ' ' + x.confianca).join(', '));
});

test('ajustar o tempo de uma frase estica as palavras e mantém a ordem', () => {
  const d = H(), f = d.frases[27];
  const a = C.ajustarTempo(d, f.id, f.inicio + 0.5, f.fim + 1.5);
  const g = a.frases.find(x => x.id === f.id), ws = g.palavras;
  assert.equal(g.inicio, +(f.inicio + 0.5).toFixed(3)); assert.equal(g.fim, +(f.fim + 1.5).toFixed(3));
  for (let i = 1; i < ws.length; i++) assert.ok(ws[i].inicio >= ws[i - 1].inicio);
  const mover = C.ajustarTempo(d, f.id, 1, 1.5);
  assert.equal(mover.frases[0].id, f.id, 'passa para o início da lista');
  assert.equal(C.ajustarTempo(d, f.id, 5, 4).frases.find(x => x.id === f.id).fim, 5.1, 'fim nunca antes do início');
});

test('juntar frases sobrepostas: a frase vai do primeiro início ao último fim', () => {
  const d = lerDialogo(JSON.stringify({ frases: [
    { voz: 'A', palavras: [{ texto: 'I', inicio: 1, fim: 1.5 }, { texto: 'am', inicio: 1.6, fim: 3.5 }] },
    { voz: 'A', palavras: [{ texto: 'your', inicio: 2, fim: 2.2 }, { texto: 'mum', inicio: 2.3, fim: 2.6 }] },
  ] }));
  const j = C.juntarComAnterior(d, d.frases[1].id);
  assert.equal(j.frases.length, 1);
  assert.equal(j.frases[0].inicio, 1); assert.equal(j.frases[0].fim, 3.5);
});
