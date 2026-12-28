// Trabalhador da análise: corre fora da página para a interface não congelar.
// Recebe o som (44,1 kHz, estéreo), devolve o .dialogo.json. Os modelos descarregam-se do Hugging Face
// na 1.ª vez e ficam guardados no browser (Cache Storage).
import * as tf from '../../vendor/transformers.web.min.js';
import * as ort from '../../vendor/ort/ort.webgpu.min.mjs';
import { loadPyodide } from '../../vendor/pyodide/pyodide.mjs';
import { analisar } from './pipeline.js';
import { MODELOS } from './modelos.js';

const RAIZ = new URL('../../', import.meta.url).href;
const CACHE = 'visualizador-modelos-v1';
const enviar = (m, t) => postMessage(m, t || []);

ort.env.wasm.wasmPaths = RAIZ + 'vendor/ort/';
ort.env.wasm.numThreads = Math.max(1, Math.min(8, (navigator.hardwareConcurrency || 4)));
tf.env.backends.onnx.wasm.wasmPaths = RAIZ + 'vendor/ort/';
tf.env.backends.onnx.wasm.numThreads = ort.env.wasm.numThreads;

// descargas: o transformers.js avisa ficheiro a ficheiro; juntamos tudo numa só conta de MB
const descargas = new Map();
function contar(nome, feito, total) {
  descargas.set(nome, { feito, total });
  let f = 0, t = 0; for (const d of descargas.values()) { f += d.feito; t += d.total || d.feito; }
  enviar({ tipo: 'descarga', feito: f, total: t, ficheiro: nome });
}
tf.env.useBrowserCache = true;
const progressoTf = p => { if (p.status === 'progress' && p.total) contar(p.file + '@' + p.name, p.loaded, p.total); if (p.status === 'done' && descargas.has(p.file + '@' + p.name)) { const d = descargas.get(p.file + '@' + p.name); contar(p.file + '@' + p.name, d.total, d.total); } };

// modelos que não são do transformers.js (Demucs, emotion2vec): descarregar uma vez e guardar
async function ficheiroModelo(url) {
  const cache = await caches.open(CACHE);
  let r = await cache.match(url);
  if (!r) {
    const resp = await fetch(url);
    if (!resp.ok) throw new Error(`Não consegui descarregar ${url.split('/').pop()} (${resp.status}).`);
    const total = +resp.headers.get('content-length') || 0, leitor = resp.body.getReader(), partes = [];
    let feito = 0;
    for (;;) { const { done, value } = await leitor.read(); if (done) break; partes.push(value); feito += value.length; contar(url, feito, total); }
    const blob = new Blob(partes);
    // guardar é um extra: sem espaço no browser, a análise continua (e descarrega de novo para a próxima)
    try { await cache.put(url, new Response(blob, { headers: { 'content-type': 'application/octet-stream', 'content-length': String(blob.size) } })); }
    catch (e) {
      // sem espaço: o transformers.js fica parado se tentar guardar o modelo seguinte, por isso deixa de guardar
      tf.env.useBrowserCache = false;
      enviar({ tipo: 'aviso', texto: 'Não há espaço neste browser para guardar os modelos: na próxima análise voltam a descarregar-se.' });
    }
    return new Uint8Array(await blob.arrayBuffer());
  }
  return new Uint8Array(await r.arrayBuffer());
}

let py = null;
async function regras() {
  if (py) return py;
  py = await loadPyodide({ indexURL: RAIZ + 'vendor/pyodide/' });
  await py.loadPackage(RAIZ + 'vendor/pyodide/numpy-2.4.6-cp314-cp314-pyemscripten_2026_0_wasm32.whl');
  for (const f of ['dialogo_voz.py', 'curvas_np.py', 'analise_web.py']) py.FS.writeFile('/home/pyodide/' + f, await (await fetch(RAIZ + 'analise/' + f)).text());
  return py;
}

onmessage = async ({ data: m }) => {
  if (m.tipo !== 'analisar') return;
  try {
    const local = m.modelos && m.modelos.startsWith('local:') ? m.modelos.slice(6) : null; // testes: modelos servidos pelo próprio sítio
    // nos testes o servidor local faz de Hugging Face (o caminho "local" do transformers.js lê ficheiros inteiros só para saber o tamanho e deixa as ligações presas)
    tf.env.allowLocalModels = false; tf.env.allowRemoteModels = true;
    if (local) { tf.env.remoteHost = new URL(local, self.location.href).href; tf.env.remotePathTemplate = '{model}/'; }
    const urlDe = id => local ? `${local}${MODELOS[id].repo}/${MODELOS[id].ficheiro}` : `https://huggingface.co/${MODELOS[id].repo}/resolve/main/${MODELOS[id].ficheiro}`;
    enviar({ tipo: 'progresso', etapa: 'preparar', rotulo: 'A preparar', fracao: 0 });
    const pyo = await regras();
    // o transformers.js passa o progress_callback a cada from_pretrained/pipeline
    const tfComProgresso = new Proxy(tf, { get(alvo, k) {
      const v = alvo[k];
      if (k === 'pipeline') return (t, rep, o = {}) => v(t, rep, { progress_callback: progressoTf, device: 'wasm', ...o });
      if (v && typeof v.from_pretrained === 'function') return { from_pretrained: (rep, o = {}) => v.from_pretrained(rep, { progress_callback: progressoTf, device: 'wasm', ...o }) };
      return v;
    } });
    const sessao = async id => ort.InferenceSession.create(await ficheiroModelo(urlDe(id)), { executionProviders: ['wasm'] });
    const dialogo = await analisar({ tf: tfComProgresso, ort, py: pyo, sessao, audio: { l: m.l, r: m.r }, vozes: m.vozes, idioma: m.idioma, isolar: m.isolar !== false, nome: m.nome,
      aoProgresso: p => enviar({ tipo: 'progresso', ...p }) });
    enviar({ tipo: 'feito', dialogo });
  } catch (e) {
    console.error(e);
    enviar({ tipo: 'erro', mensagem: String(e && e.message || e) });
  }
};
