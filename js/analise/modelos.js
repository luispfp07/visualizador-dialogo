// Os modelos da análise (os mesmos do teste de 17 dez), escritos para receber as bibliotecas de fora:
// no browser, transformers.js + onnxruntime-web; nos testes, as versões de Node.
export const MODELOS = {
  demucs: { repo: 'timcsy/demucs-web-onnx', ficheiro: 'htdemucs_embedded.onnx', mb: 180 },
  segmentacao: { repo: 'onnx-community/pyannote-segmentation-3.0', dtype: 'q8', mb: 2 },
  vozes: { repo: 'onnx-community/wespeaker-voxceleb-resnet34-LM', dtype: 'fp32', mb: 27 },
  whisper: { repo: 'onnx-community/whisper-small_timestamped', dtype: { encoder_model: 'q8', decoder_model_merged: 'q8' }, mb: 242 },
  emocao: { repo: 'Voldorn/emotion2vec-plus-large-onnx', ficheiro: 'emotion2vec_plus_large.onnx', mb: 649 },
  emocaoTexto: { repo: 'onnx-community/emotion-english-distilroberta-base-ONNX', dtype: 'q8', mb: 83 },
};
export const SR = 16000;
const ROTULOS_E2V = ['angry', 'disgusted', 'fearful', 'happy', 'neutral', 'other', 'sad', 'surprised', 'unknown'];

/** Troços de fala (pyannote, janelas de 10 s) e a impressão digital de cada um (wespeaker). */
export async function trocosDeFala(tf, audio, aoProgresso = () => {}, cancelado = () => false) {
  const segP = await tf.AutoProcessor.from_pretrained(MODELOS.segmentacao.repo);
  const segM = await tf.AutoModelForAudioFrameClassification.from_pretrained(MODELOS.segmentacao.repo, { dtype: MODELOS.segmentacao.dtype });
  const embP = await tf.AutoProcessor.from_pretrained(MODELOS.vozes.repo);
  const embM = await tf.AutoModel.from_pretrained(MODELOS.vozes.repo, { dtype: MODELOS.vozes.dtype });
  const JAN = 10 * SR, segs = [];
  for (let s = 0; s < audio.length; s += JAN) {
    if (cancelado()) throw new DOMException('cancelado', 'AbortError');
    const bocado = audio.slice(s, Math.min(audio.length, s + JAN)); if (bocado.length < SR) break;
    const inp = await segP(bocado); const { logits } = await segM(inp);
    for (const r of segP.post_process_speaker_diarization(logits, bocado.length)[0]) {
      if (r.id === 0) continue; // 0 = sem fala
      const a = s / SR + r.start, b = s / SR + r.end;
      if (b - a >= 0.4) segs.push({ a, b });
    }
    aoProgresso(0.6 * Math.min(1, (s + JAN) / audio.length));
  }
  for (let i = 0; i < segs.length; i++) {
    if (cancelado()) throw new DOMException('cancelado', 'AbortError');
    const g = segs[i], x = audio.slice(Math.floor(g.a * SR), Math.floor(g.b * SR));
    const o = await embM(await embP(x));
    g.e = Array.from((o.embeddings || Object.values(o)[0]).data);
    aoProgresso(0.6 + 0.4 * (i + 1) / segs.length);
  }
  await Promise.all([segM.dispose?.(), embM.dispose?.()]);
  return segs;
}

/** Regiões de fala para o Whisper: troços colados juntam-se (até 28 s). Sem isto o Whisper inventa texto nos silêncios. */
export function regioesDeFala(segs) {
  const S = segs.map(s => [s.a, s.b]).sort((x, y) => x[0] - y[0]), R = [];
  for (const [a, b] of S) {
    const u = R[R.length - 1];
    if (u && a - u[1] < 0.6 && b - u[0] < 28) u[1] = Math.max(u[1], b); else R.push([a, b]);
  }
  return R;
}

export const LINGUAS = { pt: 'portuguese', en: 'english', es: 'spanish', fr: 'french' };

/** Que língua se fala: o Whisper vê até 30 s de fala e diz qual dos seus marcadores de língua é o mais provável,
 * só entre as línguas que a app conhece. Sem isto, com a língua errada, o Whisper traduz em vez de transcrever. */
export async function detetarIdioma(tf, asr, audio, regioes) {
  const partes = []; let n = 0;
  for (const [a, b] of regioes) {
    const x = audio.subarray(Math.floor(a * SR), Math.ceil(b * SR));
    partes.push(x.subarray(0, Math.min(x.length, 30 * SR - n))); n += partes.at(-1).length;
    if (n >= 30 * SR) break;
  }
  const x = new Float32Array(n); let o = 0; for (const q of partes) { x.set(q, o); o += q.length; }
  const { input_features } = await asr.processor(x);
  const id = t => asr.tokenizer.convert_tokens_to_ids(t);
  const sot = new tf.Tensor('int64', [BigInt(id('<|startoftranscript|>'))], [1, 1]);
  const { logits } = await asr.model({ input_features, decoder_input_ids: sot });
  const lg = Object.keys(LINGUAS).map(c => [c, logits.data[id(`<|${c}|>`)]]);
  const m = Math.max(...lg.map(v => v[1])), soma = lg.reduce((s, v) => s + Math.exp(v[1] - m), 0);
  const prob = Object.fromEntries(lg.map(([c, v]) => [c, Math.round(1000 * Math.exp(v - m) / soma) / 1000]));
  return { idioma: lg.find(v => v[1] === m)[0], prob };
}

/** Transcrição com tempos por palavra (Whisper small), região a região. idioma: 'auto' | 'en' | 'pt' | 'es' | 'fr'.
 * Devolve { palavras, idioma, prob } (prob só quando o idioma foi detetado). */
export async function transcrever(tf, audio, regioes, idioma, aoProgresso = () => {}, cancelado = () => false, opcoes = {}) {
  const asr = await tf.pipeline('automatic-speech-recognition', MODELOS.whisper.repo, { dtype: MODELOS.whisper.dtype, ...opcoes });
  let prob = null;
  if (!LINGUAS[idioma]) ({ idioma, prob } = await detetarIdioma(tf, asr, audio, regioes));
  const lingua = LINGUAS[idioma];
  const palavras = [];
  for (let k = 0; k < regioes.length; k++) {
    if (cancelado()) throw new DOMException('cancelado', 'AbortError');
    const [a, b] = regioes[k], s0 = Math.max(0, a - 0.2);
    const x = audio.slice(Math.floor(s0 * SR), Math.ceil((b + 0.2) * SR));
    const r = await asr(x, { language: lingua, task: 'transcribe', return_timestamps: 'word', chunk_length_s: 30 });
    for (const c of r.chunks || []) {
      const t = (c.text || '').trim(); if (!t) continue;
      const i = c.timestamp[0] + s0, f = (c.timestamp[1] ?? c.timestamp[0]) + s0;
      // o Whisper separa "preocupar" de "-te": em português é uma palavra só
      const ant = palavras.at(-1);
      if (/^[-‐‑]\p{L}/u.test(t) && ant && /\p{L}$/u.test(ant.word) && i - ant.end < 0.3) { ant.word += t; ant.end = +Math.max(f, ant.end).toFixed(3); continue; }
      palavras.push({ word: t, start: +i.toFixed(3), end: +Math.max(f, i + 0.05).toFixed(3), score: null });
    }
    aoProgresso((k + 1) / regioes.length);
  }
  await asr.dispose?.();
  return { palavras, idioma, prob };
}

/** Emoção do som (emotion2vec+ large), com a mesma janela do caderno: pelo menos 1 s à volta da frase. */
export async function emocaoDoSom(ort, sessao, audio, trechos, minimo = 1.0, aoProgresso = () => {}, cancelado = () => false) {
  const out = [];
  for (let k = 0; k < trechos.length; k++) {
    if (cancelado()) throw new DOMException('cancelado', 'AbortError');
    const [a, b] = trechos[k], m = (a + b) / 2, meia = Math.max((b - a) / 2 + 0.1, minimo / 2);
    const x = audio.slice(Math.floor(Math.max(0, m - meia) * SR), Math.ceil(Math.min(audio.length / SR, m + meia) * SR));
    if (x.length < SR / 4) { out.push(null); continue; }
    const o = await sessao.run({ [sessao.inputNames[0]]: new ort.Tensor('float32', x, [1, x.length]) });
    const p = Array.from(o[sessao.outputNames[0]].data);
    const soma = p.reduce((s, v) => s + v, 0);
    const prob = Math.abs(soma - 1) < 0.02 && p.every(v => v >= 0) ? p : softmax(p);
    const r = {}; ROTULOS_E2V.forEach((l, i) => { r[l] = Math.round(prob[i] * 1000) / 1000; });
    out.push(r);
    aoProgresso((k + 1) / trechos.length);
  }
  return out;
}
const softmax = v => { const m = Math.max(...v), e = v.map(x => Math.exp(x - m)), s = e.reduce((a, b) => a + b, 0); return e.map(x => x / s); };

/** Emoção lida no texto (só inglês, como no caderno). Devolve {texto: {rótulo: prob}}. */
export async function emocaoDoTexto(tf, textos, aoProgresso = () => {}) {
  const clf = await tf.pipeline('text-classification', MODELOS.emocaoTexto.repo, { dtype: MODELOS.emocaoTexto.dtype });
  const r = {};
  for (let k = 0; k < textos.length; k++) {
    const s = textos[k];
    if (!(s in r)) {
      let o = await clf(s.slice(0, 400), { top_k: null });
      if (Array.isArray(o[0])) o = o[0];
      r[s] = Object.fromEntries(o.map(d => [d.label.toLowerCase(), Math.round(d.score * 1000) / 1000]));
    }
    aoProgresso((k + 1) / textos.length);
  }
  await clf.dispose?.();
  return r;
}
