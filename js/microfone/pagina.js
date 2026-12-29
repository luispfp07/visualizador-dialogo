// A página do microfone (protótipo): preparar os modelos, falar, ver, medir o atraso, guardar.
import { abrirMicrofone } from './captura.js';
import { Sessao } from './sessao.js';
import { Palco } from './palco.js';
import { mediana, SR } from './medidas.js';

const $ = id => document.getElementById(id), q = new URLSearchParams(location.search);
const local = (q.get('modelos') || '').startsWith('local:') ? q.get('modelos').slice(6) : null; // testes
const seg = v => v.toFixed(1).replace('.', ',') + ' s', MB = v => Math.round(v / 1e6);
const avisar = t => { $('aviso').textContent = t; $('aviso').hidden = !t; };
let palco = null, texto = null, emocao = null, emocaoPronta = false, vozes = null, vozesProntas = false, sessao = null, mic = null, t0 = 0;
const agora = () => (performance.now() - t0) / 1000;

/** Um trabalhador que responde a um pedido de cada vez; os outros esperam. */
function criar(papel, extra, aoAvisar) {
  const w = new Worker(new URL('./ouvir.js', import.meta.url), { type: 'module' }); let vez = Promise.resolve(), resolver = null;
  w.onmessage = ({ data: m }) => { if (m.tipo === 'descarga' || m.tipo === 'aquecer') aoAvisar(m); else if (resolver) { const r = resolver; resolver = null; m.tipo === 'erro' ? r[1](new Error(m.mensagem)) : r[0](m); } };
  w.onerror = e => { if (resolver) { resolver[1](new Error(e.message || 'o trabalhador parou')); resolver = null; } };
  const pedir = (m, t = []) => { const p = vez.then(() => new Promise((a, b) => { resolver = [a, b]; w.postMessage(m, t); })); vez = p.catch(() => {}); return p; };
  return { pedir, pronto: pedir({ tipo: 'preparar', papel, local, ...extra }) };
}

$('preparar').addEventListener('click', async () => {
  avisar(''); $('preparar').disabled = true; $('barra').hidden = false; const linhas = { texto: 'A preparar a transcrição', vozes: '', emocao: '' };
  const mostrar = () => { $('estado').textContent = [linhas.texto, linhas.vozes, linhas.emocao].filter(Boolean).join(' · '); };
  const de = (id, nome) => m => { linhas[id] = m.tipo === 'aquecer' ? `A aquecer ${nome}` : m.feito < m.total ? `${nome[0].toUpperCase() + nome.slice(1)}: ${MB(m.feito)} de ${MB(m.total)} MB` : `A abrir ${nome}`; if (!sessao) mostrar(); };
  mostrar();
  try {
    $('lingua').disabled = true; texto = criar('texto', { idioma: $('lingua').value }, de('texto', 'a transcrição'));
    await texto.pronto;
    await Promise.all([document.fonts.load('100px "Dito"', 'ABÇÃ'), document.fonts.load('100px "Dito Serif"', 'ABÇÃ')]);
    palco = new Palco($('palco')); linhas.texto = 'Pronto';
    $('inicio').hidden = true; $('falar').disabled = false; $('falar').focus(); mostrar();
    if ($('pessoas').value !== '1') {
      linhas.vozes = 'A abrir as vozes'; mostrar();
      vozes = criar('vozes', {}, de('vozes', 'as vozes'));
      vozes.pronto.then(() => { vozesProntas = true; linhas.vozes = 'distingue as vozes'; if (!sessao) mostrar(); }, e => { linhas.vozes = ''; avisar(`O modelo das vozes não abriu (${e.message}). O resto funciona, com uma voz só.`); if (!sessao) mostrar(); });
    }
    if ($('com-emocao').checked) {
      linhas.emocao = 'A abrir a emoção'; mostrar();
      emocao = criar('emocao', {}, de('emocao', 'a emoção'));
      emocao.pronto.then(() => { emocaoPronta = true; linhas.emocao = 'com emoção'; if (!sessao) mostrar(); }, e => { linhas.emocao = ''; avisar(`A emoção não abriu (${e.message}). O resto funciona.`); if (!sessao) mostrar(); });
    }
  } catch (e) { avisar(`Não consegui preparar a transcrição: ${e.message}`); $('preparar').disabled = false; $('lingua').disabled = false; $('barra').hidden = true; }
});

async function comecar() {
  $('falar').disabled = true; avisar(''); $('guardar').hidden = true; $('medidor').textContent = '';
  let s; t0 = 0;
  try {
    await texto.pedir({ tipo: 'recomecar' });
    mic = await abrirMicrofone(x => { if (!s) return; if (!t0) t0 = performance.now() - 1000 * x.length / SR; s.receber(x); });
  } catch (e) {
    avisar(e.name === 'NotAllowedError' ? 'O browser não deixou usar o microfone. Autoriza-o no ícone à esquerda do endereço e carrega outra vez em Falar.' : e.name === 'NotFoundError' ? 'Não encontrei nenhum microfone neste computador.' : `Não consegui abrir o microfone: ${e.message}`);
    $('falar').disabled = false; return;
  }
  palco.limpar();
  s = sessao = new Sessao({
    idioma: $('lingua').value, vozes: +$('pessoas').value, agora, pedirTexto: (x, final) => texto.pedir({ tipo: 'texto', x, final }, [x.buffer]),
    pedirEmocao: async (id, x, a, b) => emocaoPronta ? (await emocao.pedir({ tipo: 'emocao', id, x, a, b }, [x.buffer])).emocao : null,
    pedirVoz: $('pessoas').value === '1' ? null : async x => vozesProntas ? (await vozes.pedir({ tipo: 'voz', x }, [x.buffer])).e : null,
    aoMudar: ({ motivo, frase }) => {
      if (sessao !== s) return;
      palco.mudar(s.frases, agora(), motivo, frase);
      if (motivo === 'frase') $('transcricao').textContent = s.frases.at(-1).palavras.map(w => w.texto).join(' ');
    },
    aoErro: e => { console.error(e); avisar(`Uma passagem falhou: ${e.message}`); },
  });
  window.__sessao = s; $('falar').textContent = 'Parar'; $('falar').disabled = false; requestAnimationFrame(quadro);
}
async function parar() {
  const s = sessao; $('falar').disabled = true; $('estado').textContent = 'A acabar a última frase'; await mic.fechar(); mic = null; s.parar(); await s.acabar();
  $('falar').textContent = 'Falar'; $('falar').disabled = false; $('estado').textContent = s.frases.length ? `${s.frases.length} ${s.frases.length === 1 ? 'frase' : 'frases'} em ${seg(s.t)}` : 'Não ouvi nenhuma frase'; $('guardar').hidden = !s.frases.length;
  const m = medicoes(s); $('medidor').textContent = m ? `Atraso típico ${virgula(m.atraso_tipico_s)} s · 9 em 10 palavras até ${virgula(m.atraso_9_em_10_s)} s · máximo ${virgula(m.atraso_maximo_s)} s` : '';
}
$('falar').addEventListener('click', () => mic ? parar() : comecar());

let ultimo = 0;
function quadro() {
  const s = sessao; if (!s) return; requestAnimationFrame(quadro); const t = agora();
  if (t0) palco.quadro(t, s.silencioDesde);
  if (t - ultimo < 0.15 && t >= ultimo) return; ultimo = t;
  $('nivel').firstElementChild.style.transform = `scaleX(${mic ? Math.max(0, Math.min(1, ((s.curvas.db.at(-1) ?? -90) + 65) / 55)).toFixed(3) : 0})`;
  if (mic && !$('falar').disabled) $('estado').textContent = s.aFalar ? 'A ouvir-te' : s.aberta ? 'A acabar a frase' : 'À espera que fales';
  if (mic && s.atrasos.length) $('medidor').textContent = 'A medir o atraso; o resultado aparece no fim';
}

// O atraso vai do fim da palavra dita até ela aparecer. Só se mostra no fim: a meio, o número muda a cada palavra.
const virgula = v => v.toFixed(1).replace('.', ',');
function medicoes(s) {
  const a = [...s.atrasos].sort((x, y) => x - y), q = v => +a[Math.round(v * (a.length - 1))].toFixed(2);
  return a.length ? { transcricao: 'kroko-64', emocao: emocaoPronta, palavras: a.length, atraso_tipico_s: q(0.5), atraso_9_em_10_s: q(0.9), atraso_maximo_s: q(1), leitura_mediana_ms: Math.round(mediana(s.passagens)), leitura_maxima_ms: Math.round(Math.max(...s.passagens)), emocao_mediana_ms: Math.round(mediana(s.temposEmocao) ?? 0), emocoes_lidas: s.temposEmocao.length, vozes: new Set(s.frases.map(f => f.voz)).size, voz_mediana_ms: Math.round(mediana(s.temposVoz) ?? 0), leituras: s.leituras } : null;
}

function wav(x) {
  const b = new DataView(new ArrayBuffer(44 + 2 * x.length)), s = (o, t) => [...t].forEach((c, i) => b.setUint8(o + i, c.charCodeAt(0)));
  s(0, 'RIFF'); b.setUint32(4, 36 + 2 * x.length, true); s(8, 'WAVEfmt '); b.setUint32(16, 16, true); b.setUint16(20, 1, true); b.setUint16(22, 1, true); b.setUint32(24, SR, true); b.setUint32(28, 2 * SR, true); b.setUint16(32, 2, true); b.setUint16(34, 16, true); s(36, 'data'); b.setUint32(40, 2 * x.length, true);
  for (let i = 0; i < x.length; i++) b.setInt16(44 + 2 * i, Math.max(-1, Math.min(1, x[i])) * 32767, true);
  return new Blob([b], { type: 'audio/wav' });
}
$('guardar').addEventListener('click', () => {
  const s = sessao, nome = 'microfone-' + new Date().toISOString().slice(0, 16).replace(/[T:]/g, '-'), d = s.dialogo($('lingua').value);
  d.origem.medicoes = medicoes(s);
  for (const [b, f] of [[wav(s.som.subarray(0, s.n)), nome + '.wav'], [new Blob([JSON.stringify(d, null, 1)], { type: 'application/json' }), nome + '.dialogo.json']]) { const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = f; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 60000); }
});
