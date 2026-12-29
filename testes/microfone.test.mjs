import { test } from 'node:test';
import assert from 'node:assert/strict';
import { medirJanela, Curvas, Forca, DetetorFala, SR } from '../js/microfone/medidas.js';
import { partir, decidirEmocao } from '../js/microfone/texto.js';
import { abrirPacote, bandas, palavrasDe, BANDAS } from '../js/microfone/ouvinte.js';
import { Sessao } from '../js/microfone/sessao.js';
import { Vozes } from '../js/microfone/vozes.js';
import { modoDeFalar } from '../js/microfone/palco.js';
import { Momentos, letraSegura } from '../js/microfone/momentos.js';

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
test('partir: a pontuação fecha a frase quando vem mais fala; a última palavra fica sempre aberta', () => {
  const a = H('Está bem. Vamos embora.'), f = partir(a); assert.deepEqual(f.map(T), ['Está bem.']); assert.equal(T(a), 'Vamos embora.');
  const b = H('um dois três quatro cinco seis sete oito nove dez onze'); assert.equal(partir(b)[0].length, 10); assert.equal(T(b), 'onze');
  const c = H('um dois três quatro cinco seis, sete'); assert.equal(T(partir(c)[0]), 'um dois três quatro cinco seis,');
});
test('bandas: um tom puro cai na banda certa, e silêncio dá o mínimo', () => {
  const s = new Float32Array(BANDAS); bandas(i => Math.sin(2 * Math.PI * 1000 * i / SR), 5, s, 0); const m = s.indexOf(Math.max(...s)); assert.ok(m > 24 && m < 32, `${m}`);
  bandas(() => 0, 5, s, 0); assert.ok(s.every(v => v < -15));
});
test('símbolos → palavras: a pontuação junta-se à palavra, símbolos soltos não são palavras', () => {
  assert.deepEqual(palavrasDe([['▁cam', 1], ['iso', 1.2], ['las', 1.4], ['.', 1.8], ['▁', 2], ['▁e', 2.2]]), [{ word: 'camisolas.', start: 1, ultimo: 1.4 }, { word: 'e', start: 2.2, ultimo: 2.2 }]);
});
test('pacote incompleto dá erro claro', () => { assert.throws(() => abrirPacote(new Uint8Array([9, 0, 0, 0, 1])), /incompleto/); });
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
const G = [['um', 1.0, 1.3], ['dois', 1.4, 1.7], ['três.', 1.8, 2.4], ['quatro', 3.6, 4.0], ['cinco', 4.1, 4.6]];
/** Um Ouvinte a fingir: blocos de 1,28 s, e o ponto só chega no bloco a seguir à palavra. */
function fingir() {
  let n = 0, dadas = 0, blocos = 0;
  return async (y, final) => {
    n += y.length; const antes = blocos; while ((blocos + 1) * 1.28 + 0.13 <= n / SR) blocos++; const ate = final ? n / SR : blocos * 1.28, todas = G.filter(g => g[2] + 0.4 <= ate || final), palavras = todas.slice(dadas).map((g, i, a) => ({ word: g[0].replace('.', i === a.length - 1 ? '' : '.'), start: g[1] + 0.27, ultimo: g[2] })), anterior = dadas && G[dadas - 1][0];
    dadas = todas.length; return { palavras, anterior, ate, pendente: G.some((g, i) => i >= dadas && g[1] < ate), blocos: blocos - antes, ms: 1 };
  };
}
test('sessão inteira com um ouvinte a fingir: duas frases, tempos reais, pontuação atrasada, emoção no fim', async () => {
  const x = new Float32Array(7 * SR); x.set(voz(140, 1.4), 1 * SR); x.set(voz(140, 1, 0.3), 3.6 * SR);
  let t = 0, motivos = []; const s = new Sessao({ agora: () => t, aoErro: e => { throw e; }, aoMudar: m => motivos.push(m.motivo), pedirTexto: fingir(), pedirEmocao: async () => ({ angry: 0.9, neutral: 0.1 }) });
  for (let i = 0; i < x.length; i += 800) { t = i / SR; s.receber(x.slice(i, i + 800)); await new Promise(r => setTimeout(r)); }
  assert.ok(s.silencioDesde > 4.4, 'a frase fecha com o silêncio, sem carregar em Parar');
  s.parar(); await s.acabar(); const d = s.dialogo('pt');
  assert.deepEqual(d.frases.map(f => f.palavras.map(w => w.texto).join(' ')), ['um dois três.', 'quatro cinco']);
  assert.equal(s.frases[0].emocao, 'raiva'); assert.equal(motivos.filter(m => m === 'emocao').length, 2); assert.equal(s.atrasos.length, 5); assert.ok(Math.max(...s.atrasos) < 2, `${s.atrasos}`);
  assert.ok(Math.abs(d.frases[0].inicio - 1) < 0.2 && Math.abs(d.frases[1].inicio - 3.6) < 0.2, `${d.frases.map(f => f.inicio)}`);
  assert.ok(d.frases[1].palavras[0].intensidade > d.frases[0].palavras[0].intensidade); assert.ok(d.frases.every(f => f.palavras.every((w, i, a) => w.fim > w.inicio && (!i || w.inicio >= a[i - 1].inicio) && !('mostrada' in w))));
});
test('fala corrida, sem pausas: cada frase já está com a emoção antes de acabar, e fica um instante no ecrã', async () => {
  const ws = Array.from({ length: 30 }, (_, i) => [`p${i}`, 1 + i * 0.3, 1.25 + i * 0.3]), x = new Float32Array(10.2 * SR); x.set(voz(140, 9), SR);
  let t = 0, n = 0, dadas = 0, blocos = 0; const vista = new Map(), pedidos = [];
  const s = new Sessao({ agora: () => t, aoErro: e => { throw e; }, aoMudar: () => { if (s.aberta) vista.set(s.aberta.id, s.aberta.emocao); },
    pedirTexto: async (y, final) => { n += y.length; const antes = blocos; while ((blocos + 1) * 1.28 + 0.13 <= n / SR) blocos++; const ate = final ? n / SR : blocos * 1.28, todas = ws.filter(w => w[2] + 0.4 <= ate || final), palavras = todas.slice(dadas).map(w => ({ word: w[0], start: w[1] + 0.27, ultimo: w[2] })); dadas = todas.length; return { palavras, anterior: null, ate, pendente: !final, blocos: blocos - antes, ms: 1 }; },
    pedirEmocao: async (id, y) => { pedidos.push([id, y.length / SR]); return { happy: 0.8, neutral: 0.2 }; } });
  for (let i = 0; i < x.length; i += 800) { t = i / SR; s.receber(x.slice(i, i + 800)); await new Promise(r => setTimeout(r)); }
  assert.ok(s.frases.length >= 3); assert.deepEqual([...vista.values()].slice(0, 3), ['alegria', 'alegria', 'alegria']);
  assert.ok(pedidos.filter(p => p[0] === 'ao-vivo').every(p => p[1] <= 2.51));
  for (let i = 1; i < s.frases.length; i++) assert.ok(s.frases[i].palavras[0].mostrada - s.frases[i - 1].palavras.at(-1).mostrada >= 0.399);
  s.parar(); await s.acabar();
});
test('emoção: uma leitura curta com 99% não vale certeza se as leituras à volta não concordam', async () => {
  const x = new Float32Array(7 * SR); x.set(voz(140, 1.4), SR); let t = 0;
  const s = new Sessao({ agora: () => t, aoErro: e => { throw e; }, pedirTexto: fingir(), pedirEmocao: async id => id === 'ao-vivo' ? { neutral: 1 } : { sad: 0.99, neutral: 0.01 } });
  for (let i = 0; i < x.length; i += 800) { t = i / SR; s.receber(x.slice(i, i + 800)); await new Promise(r => setTimeout(r)); } s.parar(); await s.acabar();
  assert.ok(s.frases[0].medidas.emocao_probabilidades.tristeza < 0.6); assert.equal(s.frases[0].medidas.emotion2vec_bruto.sad, 0.99);
});
test('parar a meio de uma palavra: a sessão acaba e a última palavra fica', async () => {
  let t = 0; const s = new Sessao({ agora: () => t, aoErro: e => { throw e; }, pedirTexto: fingir(), pedirEmocao: async () => null }), x = new Float32Array(4.7 * SR); x.set(voz(140, 1.4), SR);
  for (let i = 0; i < x.length; i += 800) { t = i / SR; s.receber(x.slice(i, i + 800)); } s.parar(); await s.acabar(); assert.equal(s.frases.at(-1).palavras.at(-1).texto, 'cinco');
});
test('um salto de oitava do detetor de tom não parece vibrato; uma melodia verdadeira fica', () => {
  const c = new Curvas(), n = 60, por = hz => { Object.assign(c, { db: Array(n).fill(-20), ag: Array(n).fill(-10), hz }); return c.medir(0, 0.6).variacao_tom_st; };
  assert.ok(por(Array.from({ length: n }, (_, i) => i % 5 ? 150 : 300)) < 0.5); assert.ok(por(Array.from({ length: n }, (_, i) => 130 + i)) > 4);
});
test('vogal segura: encontra o som parado e não confunde com a boca a mexer', () => {
  const som = mexe => { const x = new Float32Array(1.5 * SR); for (let i = 0; i < x.length; i++) for (let h = 1; h <= 12; h++) x[i] += 0.1 * Math.sin(2 * Math.PI * 140 * h * i / SR) / h ** (1.5 + mexe * Math.sin(2 * Math.PI * 4 * i / SR)); const c = new Curvas(); c.juntar(x); const q = c.sustento(0.1, 1.3); return q ? q.fim - q.ini : 0; };
  assert.ok(som(0) > 1); assert.ok(som(0.9) < 0.3, `${som(0.9)}`);
});
test('a letra que se segura: a forte, ou a última se a palavra acabar nela', () => {
  const l = (t, fim, id) => t[letraSegura(t, fim, id)] + letraSegura(t, fim, id);
  assert.equal(l('não', true), 'ã1'); assert.equal(l('mesa', false), 'e1'); assert.equal(l('mesa', true), 'a3'); assert.equal(l('falar', false), 'a3'); assert.equal(l('quero', false), 'e2'); assert.equal(l('time', true, 'en'), 'i1'); assert.equal(letraSegura('hm', true), -1);
});
test('momentos: raros, espaçados, só em palavras com conteúdo', () => {
  const m = new Momentos(), fala = Array.from({ length: 60 }, (_, i) => ({ word: 'casa', a: i * 0.4, b: i * 0.4 + 0.35, f: 0.5, tom: 140 })); for (const i of [20, 28, 40, 50]) fala[i].f = 0.95; fala[40].word = 'não';
  const r = fala.map((p, i) => m.ler(p, fala.slice(Math.max(0, i - 3), i), fala.slice(i + 1, i + 4))); assert.deepEqual(r.flatMap((t, i) => t ? [[i, t]] : []), [[20, 'forte'], [50, 'forte']]);
});
test('vozes: outra pessoa abre uma voz nova, a mesma volta à sua, um som curto não decide nada', () => {
  const v = new Vozes(), a = [1, 0, 0.1], b = [0, 1, 0.1], u = () => ({ antes: null }), x = u();
  assert.equal(v.ler(u(), a, 2), 'A'); assert.equal(v.ler(u(), b, 0.5), 'A'); assert.equal(v.ler(x, b, 2), 'B'); assert.equal(v.ler(u(), a, 1), 'A'); assert.equal(v.ler(u(), b, 1), 'B');
  const um = new Vozes(1); um.ler(u(), a, 2); assert.equal(um.ler(u(), b, 2), 'A');
});
test('vozes: a decisão corrige-se quando se ouve mais da mesma unidade', () => {
  const v = new Vozes(), u = { antes: null }; v.ler({}, [1, 0, 0.1], 2); assert.equal(v.ler(u, [0, 1, 0.1], 1.5), 'B'); assert.equal(v.ler(u, [0.9, 0.3, 0.1], 2), 'A'); assert.deepEqual([...v.ids.keys()], ['A']);
});
test('modo de falar: só com 12 palavras, e o tom dobra-se para perto do habitual', () => {
  const w = hz => ({ medidas: { tom_hz: hz }, intensidade: 0.5 }), L = [...Array(11).fill(w(120)), w(245), w(60)];
  assert.equal(modoDeFalar(L.slice(0, 11)), null); const m = modoDeFalar(L); assert.equal(m.length, 12); assert.ok(m.every(q => q.tom_hz > 100 && q.tom_hz < 130));
});
