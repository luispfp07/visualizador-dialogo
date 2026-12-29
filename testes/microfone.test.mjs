import { test } from 'node:test';
import assert from 'node:assert/strict';
import { medirJanela, Curvas, Forca, DetetorFala, SR } from '../js/microfone/medidas.js';
import { Fala, alinharInicio, decidirEmocao } from '../js/microfone/texto.js';
import { Sessao } from '../js/microfone/sessao.js';

const H = t => t.split(' ').map((word, i) => ({ word, start: i * 0.3, end: i * 0.3 + 0.25 }));
const T = ws => ws.map(w => w.word).join(' ');
const voz = (f, s, amp = 0.1) => Float32Array.from({ length: s * SR }, (_, i) => { let v = 0; for (let h = 1; h <= 6; h++) v += Math.sin(2 * Math.PI * f * h * i / SR) / h; return amp * v; });

test('tom certo em vozes graves e agudas, sem trocar de oitava; ruído não tem tom', () => {
  for (const f of [90, 130, 210, 320]) assert.ok(Math.abs(medirJanela(voz(f, 0.04)).hz - f) < f * 0.02, `${f}`);
  let x = 1; const r = Float32Array.from({ length: 640 }, () => { x = (x * 16807) % 2147483647; return x / 2147483647 - 0.5; });
  assert.equal(medirJanela(r).hz, 0);
});
test('as curvas são iguais venha o som em que pedaços vier', () => {
  const x = voz(150, 0.5), a = new Curvas(), b = new Curvas(); a.juntar(x); for (let i = 0; i < x.length; i += 333) b.juntar(x.subarray(i, i + 333)); assert.deepEqual(a.db, b.db);
});
test('uma palavra só aparece quando duas passagens concordam, e nunca se repete', () => {
  const f = new Fala();
  assert.equal(f.passar(H('Eu não')).novas, 0);
  f.passar(H('Eu não sei.')); assert.equal(T(f.abertas), 'Eu não');
  f.passar(H('Eu não sei o que')); f.passar(H('Eu não sei o que é isso.')); assert.equal(T(f.abertas), 'Eu não sei o que');
});
test('uma palavra já mostrada em que o Whisper muda de ideias não prende as seguintes', () => {
  const f = new Fala(); f.passar(H('Eu não cei o')); f.passar(H('Eu não cei o que')); f.passar(H('Eu não sei o que é')); f.passar(H('Eu não cei o que é isso'));
  assert.equal(T(f.abertas), 'Eu não cei o que é');
});
test('com 1 s de fala a seguir, a palavra entra sem esperar por acordo', () => { const f = new Fala(); f.passar(H('um dois três quatro cinco'), false, false, 1.6); assert.equal(T(f.abertas), 'um dois'); });
test('cortar larga o som das frases fechadas e a frase aberta continua sem repetir palavras', () => {
  const f = new Fala(); f.passar(H('Está bem. Vamos embora')); f.passar(H('Está bem. Vamos embora já')); assert.equal(T(f.abertas), 'Vamos embora');
  const c = f.cortar(); assert.ok(c >= 0.55 && c <= 0.6, c); f.passar(H('Vamos embora já hoje')); assert.equal(T(f.abertas), 'Vamos embora já');
});
test('sem pontuação, uma fala longa fecha-se à força para as leituras não crescerem', () => { const f = new Fala(); f.passar(H('a b c d e f')); const r = f.passar(H('a b c d e f g'), false, true); assert.equal(T(r.frases[0]), 'a b c d e'); assert.ok(f.cortar() !== null); });
test('a última passagem corrige a frase aberta', () => {
  const f = new Fala(); f.passar(H('Eu não cei o')); f.passar(H('Eu não cei o que'));
  const r = f.passar(H('Eu não sei o que é.'), true); assert.equal(T(r.frases[0]), 'Eu não sei o que é.'); assert.ok(r.mudou);
});
test('o ponto fecha a frase só quando vem mais fala a seguir; a fechada não volta', () => {
  const f = new Fala(); f.passar(H('Está bem. Vamos')); let r = f.passar(H('Está bem. Vamos embora')); assert.equal(T(r.frases[0]), 'Está bem.'); assert.equal(T(f.abertas), 'Vamos');
  r = f.passar(H('Está bem. Vamos embora já.'), true); assert.deepEqual(r.frases.map(T), ['Vamos embora já.']);
});
test('se a última passagem vier vazia, o que já se viu fica', () => { const f = new Fala(); f.passar(H('Olá tudo')); f.passar(H('Olá tudo bem')); assert.equal(T(f.passar([], true).frases[0]), 'Olá tudo'); });
test('alinharInicio tolera uma palavra diferente ou a mais', () => { assert.equal(alinharInicio(H('a b c'), H('a x c d')), 3); assert.equal(alinharInicio(H('a b c'), H('a b b c d')), 4); assert.equal(alinharInicio([], H('a')), 0); });
test('força: o normal vale 0,5, mais alto e agudo sobe, mais baixo desce', () => {
  const f = new Forca(), n = { volume_db: -30, agudos_db: -15, tom_hz: 120 }; for (let i = 0; i < 9; i++) f.aprender(n);
  assert.equal(f.de(n), 0.5); assert.ok(f.de({ volume_db: -18, agudos_db: -6, tom_hz: 165 }) > 0.85); assert.ok(f.de({ volume_db: -42, agudos_db: -22, tom_hz: 105 }) < 0.25);
});
test('detetor: encontra a fala no meio do ruído da sala e fecha-a depois de 0,6 s', () => {
  const db = [...Array(100).fill(-60), ...Array(100).fill(-30), ...Array(30).fill(-60), ...Array(50).fill(-32), ...Array(100).fill(-60)], ev = new DetetorFala().ler(db);
  assert.deepEqual(ev.map(e => e.tipo), ['inicio', 'fim']); assert.ok(Math.abs(ev[0].t - 0.75) < 0.1 && Math.abs(ev[1].t - 3.0) < 0.1);
});
test('emoção: as regras do caderno', () => {
  assert.deepEqual(decidirEmocao({ angry: 0.7, neutral: 0.25, sad: 0.05 }).mistura, { raiva: 0.74, neutro: 0.26 });
  const d = decidirEmocao({ sad: 0.3, neutral: 0.29, happy: 0.21, angry: 0.2 }); assert.equal(d.emocao, 'neutro'); assert.deepEqual(d.mistura, { neutro: 0.7, tristeza: 0.3 });
});
test('sessão inteira com um Whisper a fingir: duas frases, tempos reais, emoção no fim', async () => {
  const x = new Float32Array(5 * SR); x.set(voz(140, 1.5), 1 * SR); x.set(voz(140, 1, 0.3), 3.6 * SR);
  let t = 0, motivos = []; const s = new Sessao({ agora: () => t, aoErro: e => { throw e; }, aoMudar: m => motivos.push(m.motivo),
    pedirTexto: async y => ({ ms: 1, palavras: H(['um', 'dois', 'três', 'quatro', 'cinco'].slice(0, Math.max(1, Math.floor((y.length / SR - 0.3) / 0.3))).join(' ')).map(w => ({ ...w, start: w.start + 0.3, end: w.end + 0.4 })) }), pedirEmocao: async () => ({ angry: 0.9, neutral: 0.1 }) });
  for (let i = 0; i < x.length; i += 800) { t = i / SR; s.receber(x.slice(i, i + 800)); await new Promise(r => setTimeout(r)); }
  s.parar(); await s.acabar();
  assert.equal(s.frases.length, 2); assert.equal(s.frases[0].emocao, 'raiva'); assert.equal(motivos.filter(m => m === 'emocao').length, 2);
  const d = s.dialogo('pt'); assert.ok(Math.abs(d.frases[0].inicio - 1) < 0.2 && Math.abs(d.frases[1].inicio - 3.6) < 0.2, `${d.frases.map(f => f.inicio)}`);
  assert.ok(d.frases[1].palavras[0].intensidade > d.frases[0].palavras[0].intensidade, JSON.stringify(d.frases.map(f => f.palavras.map(w => [w.inicio, w.fim, w.intensidade, w.medidas])))); assert.ok(d.frases.every(f => f.palavras.every((w, i, a) => w.fim > w.inicio && (!i || w.inicio >= a[i - 1].inicio) && !('mostrada' in w))));
});
