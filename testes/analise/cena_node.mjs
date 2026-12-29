// Análise completa em Node (mesmo código do browser, bibliotecas de Node), para comparar com o caderno.
// Uso: node testes/analise/cena_node.mjs VIDEO SAIDA.json [vozes] [idioma]
//   precisa de: /tmp/b/npm (transformers + onnxruntime-node), /tmp/b/models (modelos), /tmp/b/pyweb (Pyodide + numpy)
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import { analisar } from '../../js/analise/pipeline.js';
import { MODELOS } from '../../js/analise/modelos.js';
// experiências: WHISPER=repo[:dtype] troca o modelo de transcrição; ISOLAR=0 analisa sem isolar a voz
if (process.env.TEXTO_PT === '1') MODELOS.emocaoTextoPt.ligado = true;
if (process.env.WHISPER) { const [repo, q = 'q8'] = process.env.WHISPER.split(':'); MODELOS.whisper = { ...MODELOS.whisper, repo, dtype: { encoder_model: q, decoder_model_merged: q } }; }
const require = createRequire('/tmp/b/npm/');
const ort = require('onnxruntime-node');
const tf = await import('/tmp/b/npm/node_modules/@huggingface/transformers/dist/transformers.node.mjs');
const { loadPyodide } = await import('/tmp/b/pyweb/pyodide.mjs');
tf.env.localModelPath = '/tmp/b/models/'; tf.env.allowRemoteModels = false;

const [video, saida, vozes = '3', idioma = 'en'] = process.argv.slice(2);
const AQUI = new URL('../../', import.meta.url).pathname;
const pcm = execFileSync('ffmpeg', ['-v', 'error', '-i', video, '-ac', '2', '-ar', '44100', '-f', 'f32le', '-'], { maxBuffer: 1 << 30 });
const st = new Float32Array(pcm.buffer, pcm.byteOffset, pcm.length / 4), n = st.length / 2;
const l = new Float32Array(n), r = new Float32Array(n); for (let i = 0; i < n; i++) { l[i] = st[2 * i]; r[i] = st[2 * i + 1]; }

const py = await loadPyodide({ indexURL: '/tmp/b/pyweb/' });
await py.loadPackage('/tmp/b/pyweb/numpy-2.4.6-cp314-cp314-pyemscripten_2026_0_wasm32.whl');
for (const f of ['dialogo_voz.py', 'curvas_np.py', 'analise_web.py']) py.FS.writeFile('/home/pyodide/' + f, fs.readFileSync(AQUI + 'analise/' + f, 'utf8'));
const FICH = { demucs: '/tmp/b/models/timcsy/demucs-web-onnx/htdemucs_embedded.onnx', emocao: '/tmp/b/models/Voldorn/emotion2vec-plus-large-onnx/emotion2vec_plus_large.onnx' };
const sessao = id => ort.InferenceSession.create(FICH[id]);
let ult = '';
// intermédios guardados ao lado da saída: a 2.ª corrida salta o Demucs, os troços e o Whisper
const IM = saida + '.intermedios';
const intermedios = {};
if (fs.existsSync(IM + '.json')) { Object.assign(intermedios, JSON.parse(fs.readFileSync(IM + '.json', 'utf8'))); const b = fs.readFileSync(IM + '.f32'); intermedios.voz16 = new Float32Array(b.buffer, b.byteOffset, b.length / 4); }
const guardarIM = () => { if (intermedios.voz16) fs.writeFileSync(IM + '.f32', Buffer.from(intermedios.voz16.buffer, intermedios.voz16.byteOffset, intermedios.voz16.byteLength)); fs.writeFileSync(IM + '.json', JSON.stringify({ segs: intermedios.segs, fala: intermedios.fala, words: intermedios.words, idioma: intermedios.idioma })); };
process.on('exit', guardarIM);
const d = await analisar({ tf, ort, py, sessao, audio: { l, r }, vozes: +vozes, idioma, isolar: process.env.ISOLAR !== '0', nome: video.split('/').pop(), intermedios,
  aoProgresso: p => { const s = `${p.etapa} ${Math.round(p.fracao * 100)}%`; if (s !== ult) { ult = s; console.log(new Date().toISOString().slice(11, 19), s); } } });
fs.writeFileSync(saida, JSON.stringify(d));
console.log('tempos', d.origem.tempos_processamento_s, 'frases', d.frases.length);
