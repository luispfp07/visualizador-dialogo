// Trabalhador do microfone. Há três, um por papel, para não se atrasarem uns aos outros:
// 'texto' (Kroko), 'emocao' (emotion2vec+) e 'vozes' (WeSpeaker), todos no processador.
import * as ort from '../../vendor/ort/ort.webgpu.min.mjs';
import { MODELOS, emocaoDoSom } from '../analise/modelos.js';
import { Ouvinte } from './ouvinte.js';
import { impressao } from './vozes.js';

const RAIZ = new URL('../../', import.meta.url).href, CACHE = 'visualizador-modelos-v1'; // a mesma cópia dos modelos que a análise usa
ort.env.wasm.wasmPaths = RAIZ + 'vendor/ort/';
let ouvinte = null, sessao = null;

const descargas = new Map();
function contar(id, feito, total) { descargas.set(id, [feito, total]); let f = 0, t = 0; for (const [a, b] of descargas.values()) { f += a; t += b; } postMessage({ tipo: 'descarga', feito: f, total: t }); }

async function descarregar(repo, ficheiro, local) {
  const url = local ? `${local}${repo}/${ficheiro}` : `https://huggingface.co/${repo}/resolve/main/${ficheiro}`;
  const cache = await caches.open(CACHE); let r = await cache.match(url); if (r) return new Uint8Array(await r.arrayBuffer());
  r = await fetch(url); if (!r.ok) throw new Error(`o Hugging Face respondeu ${r.status}`);
  const total = +r.headers.get('content-length') || 0, partes = [], leitor = r.body.getReader(); let feito = 0;
  for (;;) { const { done, value } = await leitor.read(); if (done) break; partes.push(value); feito += value.length; contar(url, feito, total); }
  if (total && feito < total) throw new Error('a descarga ficou a meio');
  const blob = new Blob(partes); try { await cache.put(url, new Response(blob)); } catch { /* sem espaço: descarrega-se outra vez para a próxima */ }
  return new Uint8Array(await blob.arrayBuffer());
}
const fios = n => { ort.env.wasm.numThreads = self.crossOriginIsolated ? Math.min(n, Math.max(1, (navigator.hardwareConcurrency || 4) - 2)) : 1; };
// modelos da comunidade Kroko/Banafo, licença CC-BY-SA; o "64" é a versão de atraso mais curto
async function prepararTexto({ idioma, local }) {
  fios(2); ouvinte = await Ouvinte.abrir(ort, await descarregar('Banafo/Kroko-ASR', `Kroko-${idioma.toUpperCase()}-Community-64-L-Streaming-001.data`, local));
  postMessage({ tipo: 'aquecer' }); await ouvinte.ouvir(new Float32Array(16000), true); ouvinte.recomecar();
}
async function prepararEmocao({ local }) { fios(4); sessao = await ort.InferenceSession.create(await descarregar(MODELOS.emocao.repo, MODELOS.emocao.ficheiro, local), { executionProviders: ['wasm'] }); }
async function prepararVozes({ local }) { fios(2); sessao = await ort.InferenceSession.create(await descarregar(MODELOS.vozes.repo, 'onnx/model.onnx', local), { executionProviders: ['wasm'] }); await impressao(ort, sessao, new Float32Array(16000)); }

onmessage = async ({ data: m }) => {
  try {
    if (m.tipo === 'preparar') { await { texto: prepararTexto, emocao: prepararEmocao, vozes: prepararVozes }[m.papel](m); postMessage({ tipo: 'pronto' }); }
    if (m.tipo === 'recomecar') { ouvinte.recomecar(); postMessage({ tipo: 'pronto' }); }
    if (m.tipo === 'texto') { const t = performance.now(), r = await ouvinte.ouvir(m.x, m.final); postMessage({ tipo: 'texto', ...r, ms: performance.now() - t }); }
    if (m.tipo === 'voz') { const t = performance.now(), e = await impressao(ort, sessao, m.x); postMessage({ tipo: 'voz', e, ms: performance.now() - t }); }
    if (m.tipo === 'emocao') { const t = performance.now(), [e] = await emocaoDoSom(ort, sessao, m.x, [[m.a, m.b]]); postMessage({ tipo: 'emocao', id: m.id, emocao: e, ms: performance.now() - t }); }
  } catch (e) { console.error(e); postMessage({ tipo: 'erro', de: m.tipo, mensagem: String(e && e.message || e) }); }
};
