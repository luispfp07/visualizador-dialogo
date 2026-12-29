// Trabalhador do microfone. Há dois, um por papel, para a emoção não atrasar as palavras:
// 'texto' (Whisper, na placa gráfica) e 'emocao' (emotion2vec+, no processador).
import * as tf from '../../vendor/transformers.web.min.js';
import * as ort from '../../vendor/ort/ort.webgpu.min.mjs';
import { MODELOS, LINGUAS, INVENTADAS, semCiclos, emocaoDoSom, SR } from '../analise/modelos.js';

const RAIZ = new URL('../../', import.meta.url).href, CACHE = 'visualizador-modelos-v1'; // a mesma cópia dos modelos que a análise usa
ort.env.wasm.wasmPaths = RAIZ + 'vendor/ort/'; tf.env.backends.onnx.wasm.wasmPaths = RAIZ + 'vendor/ort/';
tf.env.allowLocalModels = false; tf.env.useBrowserCache = true;
let asr = null, sessao = null;

const descargas = new Map();
function contar(id, feito, total) { descargas.set(id, [feito, total]); let f = 0, t = 0; for (const [a, b] of descargas.values()) { f += a; t += b; } postMessage({ tipo: 'descarga', feito: f, total: t }); }

async function prepararTexto({ tamanho, dispositivo, local }) {
  if (local) { tf.env.remoteHost = new URL(local, self.location.href).href; tf.env.remotePathTemplate = '{model}/'; }
  const gpu = dispositivo === 'webgpu';
  tf.env.backends.onnx.wasm.numThreads = self.crossOriginIsolated ? Math.min(4, navigator.hardwareConcurrency || 4) : 1;
  asr = await tf.pipeline('automatic-speech-recognition', `onnx-community/whisper-${tamanho}_timestamped`, {
    device: gpu ? 'webgpu' : 'wasm', dtype: gpu ? { encoder_model: 'fp32', decoder_model_merged: 'q4' } : { encoder_model: 'q8', decoder_model_merged: 'q8' },
    progress_callback: p => { if (p.status === 'progress' && p.total) contar(p.file, p.loaded, p.total); } });
  // a 1.ª passagem na placa gráfica é muito mais lenta (compila os programas): faz-se já, com ruído
  postMessage({ tipo: 'aquecer' });
  await asr(Float32Array.from({ length: SR }, () => (Math.random() - 0.5) * 1e-3), { language: 'portuguese', task: 'transcribe', return_timestamps: 'word', max_new_tokens: 8 });
}
async function prepararEmocao({ local }) {
  const url = local ? `${local}${MODELOS.emocao.repo}/${MODELOS.emocao.ficheiro}` : `https://huggingface.co/${MODELOS.emocao.repo}/resolve/main/${MODELOS.emocao.ficheiro}`;
  ort.env.wasm.numThreads = self.crossOriginIsolated ? Math.min(4, Math.max(1, (navigator.hardwareConcurrency || 4) - 2)) : 1;
  const cache = await caches.open(CACHE); let r = await cache.match(url), dados;
  if (r) dados = await r.arrayBuffer();
  else {
    r = await fetch(url); if (!r.ok) throw new Error(`Não consegui descarregar o modelo da emoção (${r.status}).`);
    const total = +r.headers.get('content-length') || 0, partes = [], leitor = r.body.getReader(); let feito = 0;
    for (;;) { const { done, value } = await leitor.read(); if (done) break; partes.push(value); feito += value.length; contar(url, feito, total); }
    const blob = new Blob(partes); try { await cache.put(url, new Response(blob)); } catch { /* sem espaço: descarrega-se outra vez para a próxima */ }
    dados = await blob.arrayBuffer();
  }
  sessao = await ort.InferenceSession.create(new Uint8Array(dados), { executionProviders: ['wasm'] });
}

async function transcrever(x, idioma) {
  // a fala baixa ouve-se melhor se subir: o pico de 10 ms fica a −20 dBFS (como na análise)
  let pico = 0; for (let i = 0; i + 160 <= x.length; i += 160) { let e = 0; for (let k = i; k < i + 160; k++) e += x[k] * x[k]; pico = Math.max(pico, e / 160); }
  const g = pico > 0 ? Math.min(31.6, Math.max(0.5, 0.1 / Math.sqrt(pico))) : 1, y = x.map(v => v * g), dur = x.length / SR;
  // sem limite, um ciclo do Whisper prendia tudo durante meio minuto
  let r; try { r = await asr(y, { language: LINGUAS[idioma], task: 'transcribe', return_timestamps: 'word', max_new_tokens: Math.round(16 + 9 * dur) }); }
  catch (e) { if (/non-empty array/.test(e.message)) return []; throw e; } // o Whisper não escreveu nada (o transformers.js dá erro em vez de vazio)
  const ditas = (r.chunks || []).filter(c => (c.text || '').trim());
  if (dur < 1.6 && (ditas.length > 1 + 8 * dur || INVENTADAS.test((r.text || '').trim()))) return [];
  const ws = [];
  for (const c of ditas) {
    const t = c.text.trim(); if (!/[\p{L}\p{N}]/u.test(t)) continue;
    const a = Math.min(c.timestamp[0], dur - 0.05), b = Math.min(c.timestamp[1] ?? a + 0.2, dur), u = ws.at(-1);
    if (/(\p{L})\1{5,}/iu.test(t)) continue;
    if (/^[-‐‑]\p{L}/u.test(t) && u) { u.word += t; u.end = Math.max(b, u.end); continue; }
    ws.push({ word: t, start: a, end: Math.max(b, a + 0.05) });
  }
  return semCiclos(ws);
}

onmessage = async ({ data: m }) => {
  try {
    if (m.tipo === 'preparar') { await (m.papel === 'texto' ? prepararTexto(m) : prepararEmocao(m)); postMessage({ tipo: 'pronto' }); }
    if (m.tipo === 'texto') { const t = performance.now(), palavras = await transcrever(m.x, m.idioma); postMessage({ tipo: 'texto', palavras, ms: performance.now() - t }); }
    if (m.tipo === 'emocao') { const t = performance.now(), [e] = await emocaoDoSom(ort, sessao, m.x, [[m.a, m.b]]); postMessage({ tipo: 'emocao', id: m.id, emocao: e, ms: performance.now() - t }); }
  } catch (e) { console.error(e); postMessage({ tipo: 'erro', de: m.tipo, mensagem: String(e && e.message || e) }); }
};
