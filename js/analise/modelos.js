// Os modelos da análise (os mesmos do teste de 17 dez), escritos para receber as bibliotecas de fora:
// no browser, transformers.js + onnxruntime-web; nos testes, as versões de Node.
export const MODELOS = {
  demucs: { repo: 'timcsy/demucs-web-onnx', ficheiro: 'htdemucs_embedded.onnx', mb: 180 },
  segmentacao: { repo: 'onnx-community/pyannote-segmentation-3.0', dtype: 'q8', mb: 2 },
  vozes: { repo: 'onnx-community/wespeaker-voxceleb-resnet34-LM', dtype: 'fp32', mb: 27 },
  whisper: { repo: 'onnx-community/whisper-small_timestamped', dtype: { encoder_model: 'q8', decoder_model_merged: 'q8' }, mb: 242 },
  emocao: { repo: 'Voldorn/emotion2vec-plus-large-onnx', ficheiro: 'emotion2vec_plus_large.onnx', mb: 649 },
  emocaoTexto: { repo: 'onnx-community/emotion-english-distilroberta-base-ONNX', dtype: 'q8', mb: 83 },
  // português: xlm-emo-t (o do caderno), convertido para ONNX; ainda não publicado em lado nenhum, por isso desligado
  emocaoTextoPt: { repo: 'local/xlm-emo-t', dtype: 'q8', mb: 279, ligado: false },
};
export const SR = 16000;
const ROTULOS_E2V = ['angry', 'disgusted', 'fearful', 'happy', 'neutral', 'other', 'sad', 'surprised', 'unknown'];

/** Troços de fala (pyannote, janelas de 10 s) e a impressão digital de cada um (wespeaker). */
export async function trocosDeFala(tf, audio, aoProgresso = () => {}, cancelado = () => false) {
  const segP = await tf.AutoProcessor.from_pretrained(MODELOS.segmentacao.repo);
  const segM = await tf.AutoModelForAudioFrameClassification.from_pretrained(MODELOS.segmentacao.repo, { dtype: MODELOS.segmentacao.dtype });
  const embP = await tf.AutoProcessor.from_pretrained(MODELOS.vozes.repo);
  const embM = await tf.AutoModel.from_pretrained(MODELOS.vozes.repo, { dtype: MODELOS.vozes.dtype });
  const JAN = 10 * SR, segs = [], todos = [];
  for (let s = 0; s < audio.length; s += JAN) {
    if (cancelado()) throw new DOMException('cancelado', 'AbortError');
    const bocado = audio.slice(s, Math.min(audio.length, s + JAN)); if (bocado.length < SR) break;
    const inp = await segP(bocado); const { logits } = await segM(inp);
    for (const r of segP.post_process_speaker_diarization(logits, bocado.length)[0]) {
      if (r.id === 0) continue; // 0 = sem fala
      const a = s / SR + r.start, b = s / SR + r.end;
      // os troços curtos (e os que a janela de 10 s corta ao meio) também são fala: guardam-se para o Whisper,
      // mas só os de 0,4 s ou mais têm impressão digital da voz
      todos.push([a, b]);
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
  segs.fala = todos;
  return segs;
}

/** Fala dita muito baixo ou sussurrada, que o pyannote não marca (sussurro não tem voz): partes de pelo menos 0,25 s
 * em que a voz isolada fica a menos de 25 dB do volume alto da cena (percentil 95). Buracos de até 0,3 s juntam-se. */
export function falaBaixa(audio) {
  const H = SR / 100, n = Math.floor(audio.length / H), db = new Float32Array(n);
  for (let i = 0; i < n; i++) { let e = 0; for (let k = i * H; k < (i + 1) * H; k++) e += audio[k] * audio[k]; db[i] = 10 * Math.log10(e / H + 1e-10); }
  const p95 = Float32Array.from(db).sort()[Math.floor(0.95 * (n - 1))], lim = p95 - 25, R = [];
  let a = -1, ult = -100;
  for (let i = 0; i <= n; i++) {
    const on = i < n && db[i] >= lim;
    if (on) { if (a < 0 || i - ult > 30) { if (a >= 0 && ult - a >= 25) R.push([a / 100, (ult + 1) / 100]); a = i; } ult = i; }
  }
  if (a >= 0 && ult - a >= 25) R.push([a / 100, (ult + 1) / 100]);
  return R;
}

/** Regiões de fala para o Whisper: troços colados juntam-se (até 28 s). Sem isto o Whisper inventa texto nos silêncios. */
export function regioesDeFala(segs, extra = []) {
  const S = [...(segs.fala || segs.map(s => [s.a, s.b])), ...extra].sort((x, y) => x[0] - y[0]), R = [];
  for (const [a, b] of S) {
    const u = R[R.length - 1];
    if (u && b <= u[1]) continue; // já coberto
    if (u && a - u[1] < 0.6 && b - u[0] < 28) u[1] = Math.max(u[1], b);
    else R.push([u ? Math.max(a, u[1]) : a, b]); // nunca duas regiões sobre o mesmo som (o Whisper escrevia as palavras duas vezes)
  }
  return R;
}

// frases que o Whisper escreve em silêncios ou ruídos curtos
export const INVENTADAS = /^(thank you|thanks for watching|thank you for watching|bye|you|obrigad[oa]|legendas pela comunidade.*|gracias|merci|tchau|tchau, tchau)[.!]*$/i;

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
  const palavras = [], descartadas = [];
  for (let k = 0; k < regioes.length; k++) {
    if (cancelado()) throw new DOMException('cancelado', 'AbortError');
    const [a, b] = regioes[k], s0 = Math.max(0, a - 0.2);
    const x = audio.slice(Math.floor(s0 * SR), Math.ceil((b + 0.2) * SR));
    // o Whisper ouve pior o que é dito baixo: cada região sobe (até 30 dB) para o pico de 10 ms ficar a −20 dBFS
    let pico = 0; for (let i = 0; i + 160 <= x.length; i += 160) { let e = 0; for (let k = i; k < i + 160; k++) e += x[k] * x[k]; pico = Math.max(pico, e / 160); }
    const ganho = pico > 0 ? Math.min(31.6, Math.max(0.5, 0.1 / Math.sqrt(pico))) : 1;
    if (ganho !== 1) for (let i = 0; i < x.length; i++) x[i] *= ganho;
    const r = await asr(x, { language: lingua, task: 'transcribe', return_timestamps: 'word', chunk_length_s: 30 });
    // numa região muito curta o Whisper às vezes inventa ("Thank you.", "Obrigado."): mais palavras do que cabem no tempo, deita-se fora
    const ditas = (r.chunks || []).filter(c => (c.text || '').trim());
    if (b - a < 1.2 && (ditas.length > 1 + 8 * (b - a) || INVENTADAS.test((r.text || '').trim()))) { descartadas.push([+a.toFixed(2), +b.toFixed(2), (r.text || '').trim()]); aoProgresso((k + 1) / regioes.length); continue; }
    const desde = palavras.length;
    for (const c of r.chunks || []) {
      const t = (c.text || '').trim(); if (!t) continue;
      // o Whisper às vezes entra em ciclo numa letra ("Rrrrrr…" com centenas de letras): não é fala
      if (/(\p{L})\1{5,}/iu.test(t) && t.length > 12) continue;
      // os tempos do Whisper às vezes saltam para lá do pedaço que ouviu (no fim de uma cena: "Tchau." 20 s depois do fim); ficam dentro dele
      const fimR = s0 + x.length / SR;
      const i = Math.min(c.timestamp[0] + s0, fimR - 0.05), f = Math.min((c.timestamp[1] ?? c.timestamp[0]) + s0, fimR);
      // o Whisper separa "preocupar" de "-te": em português é uma palavra só
      const ant = palavras.at(-1);
      if (/^[-‐‑]\p{L}/u.test(t) && ant && /\p{L}$/u.test(ant.word) && i - ant.end < 0.3) { ant.word += t; ant.end = +Math.max(f, ant.end).toFixed(3); continue; }
      palavras.push({ word: t, start: +i.toFixed(3), end: +Math.max(f, i + 0.05).toFixed(3), score: null });
    }
    palavras.splice(desde, Infinity, ...semCiclos(palavras.slice(desde)));
    aoProgresso((k + 1) / regioes.length);
  }
  await asr.dispose?.();
  return { palavras, idioma, prob, descartadas };
}

/** O Whisper às vezes entra em ciclo: a mesma palavra ("hum, hum…" 200 vezes em 3 s) ou a mesma frase
 * ("Eu estou me achando de um chão de banho." 20 vezes em 7 s). Fica a primeira vez; uma palavra só pode repetir-se
 * até 4 vezes seguidas ("vai, vai, vai, vai!"), uma sequência de 2 a 12 palavras só uma vez a seguir à outra. */
export function semCiclos(palavras) {
  const nn = w => w.word.toLowerCase().replace(/[^\p{L}\p{N}]/gu, ''), k = palavras.map(nn), out = [];
  const igual = (a, b, n) => { for (let j = 0; j < n; j++) if (k[a + j] !== k[b + j] || !k[a + j]) return false; return true; };
  for (let p = 0; p < palavras.length;) {
    let saltou = false;
    for (let n = 1; n <= 12 && !saltou; n++) {
      const minimo = n === 1 ? 5 : 3; // vezes seguidas para ser ciclo
      let vezes = 1; while (p + (vezes + 1) * n <= k.length && igual(p, p + vezes * n, n)) vezes++;
      if (vezes >= minimo) { const fica = n === 1 ? 4 : 1; out.push(...palavras.slice(p, p + fica * n)); p += vezes * n; saltou = true; }
    }
    if (!saltou) out.push(palavras[p++]);
  }
  return out;
}

/** Acerta os tempos das palavras. O Whisper do transformers.js marca-as em média 0,12 s (início) e 0,15 s (fim)
 * depois do que se ouve, e estica-as até à palavra seguinte. Recua esse atraso e corta o início e o fim de cada palavra
 * onde o som da voz isolada fica 20 dB abaixo do pico da palavra (e 30 dB abaixo do volume alto da cena).
 * Na Hereditary, contra o caderno: início mediana 0,11 → 0,04 s, fim 0,16 → 0,06 s (p90 0,44 → 0,22 s). */
export const ATRASO = { inicio: 0.12, fim: 0.15, rel_db: 20, piso_db: 30 };
export function acertarTempos(palavras, audio, atraso = ATRASO) {
  const H = SR / 100, n = Math.floor(audio.length / H), db = new Float32Array(n);
  for (let i = 0; i < n; i++) { let e = 0; for (let k = i * H; k < (i + 1) * H; k++) e += audio[k] * audio[k]; db[i] = 10 * Math.log10(e / H + 1e-10); }
  const ord = Float32Array.from(db).sort(), p95 = ord[Math.floor(0.95 * (n - 1))] ?? -20;
  return palavras.map(w => {
    let s = Math.max(0, w.start - atraso.inicio), e = Math.max(s + 0.05, w.end - atraso.fim);
    const a = Math.floor(s * 100), b = Math.min(n, Math.floor(e * 100) + 1);
    if (b - a > 3) {
      let pico = -Infinity; for (let i = a; i < b; i++) pico = Math.max(pico, db[i]);
      const lim = Math.max(pico - atraso.rel_db, p95 - atraso.piso_db);
      let i0 = a; while (i0 < b && db[i0] < lim) i0++;
      let i1 = b - 1; while (i1 > i0 && db[i1] < lim) i1--;
      if (i0 < b) { s = Math.max(s, i0 / 100); e = Math.min(e, (i1 + 1) / 100); }
    }
    return { ...w, start: +s.toFixed(3), end: +Math.max(e, s + 0.05).toFixed(3) };
  });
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
export async function emocaoDoTexto(tf, textos, aoProgresso = () => {}, modelo = MODELOS.emocaoTexto) {
  const clf = await tf.pipeline('text-classification', modelo.repo, { dtype: modelo.dtype });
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
