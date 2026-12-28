// Alinhamento forçado das palavras (o mesmo que o WhisperX faz no caderno): um modelo wav2vec2 lê o som letra a letra
// e encaixa nele o texto já transcrito. Dá o início e o fim de cada palavra ao centésimo, que é o que a vogal
// prolongada precisa (o Whisper do browser estica as palavras curtas até à seguinte).
// Modelos iguais aos que o WhisperX escolhe para cada língua.
import { SR } from './modelos.js';

export const ALINHADORES = {
  // letras: o vocabulário do modelo pela ordem dos ids (0–3 são símbolos especiais, 0 = vazio)
  en: { repo: 'onnx-community/wav2vec2-base-960h-ONNX', dtype: 'q8', mb: 95, maiusculas: true, letras: "____|ETAONIHSRDLUMWCFGYPBVK'XJQZ" },
  pt: { repo: 'onnx-community/wav2vec2-large-xlsr-53-portuguese-ONNX', dtype: 'q4', mb: 241, maiusculas: false, letras: "____|'-abcdefghijklmnopqrstuvwxyzàáâãçéêíóôõúü" },
};

const BLOCO_MAX = 20, PAUSA = 0.8, MARGEM = 0.35;

// blocos de palavras seguidas (cortam nas pausas e a cada ~20 s), cada um com o seu pedaço de som
function blocos(palavras, dur) {
  const B = [];
  let cur = null;
  palavras.forEach((w, i) => {
    if (!cur || w.start - palavras[i - 1].end > PAUSA || w.end - cur.a > BLOCO_MAX) { cur = { i0: i, i1: i, a: w.start }; B.push(cur); }
    cur.i1 = i; cur.b = w.end;
  });
  // a margem de cada bloco não entra pelo vizinho
  B.forEach((c, k) => {
    const ant = k ? B[k - 1].b : 0, seg = k + 1 < B.length ? B[k + 1].a : dur;
    c.s = Math.max(0, c.a - MARGEM, (ant + c.a) / 2); c.e = Math.min(dur, c.b + MARGEM, (c.b + seg) / 2);
  });
  return B;
}

// caminho mais provável que passa pelas letras pela ordem (trellis + backtrack, como no tutorial do torchaudio)
function caminho(em, T, C, tokens) {
  const J = tokens.length, NEG = -1e30;
  const tr = new Float32Array((T + 1) * (J + 1)).fill(NEG);
  const at = (t, j) => t * (J + 1) + j;
  tr[at(0, 0)] = 0;
  for (let t = 0; t < T; t++) {
    const b = em[t * C]; // em[.,0] = vazio (<pad>)
    tr[at(t + 1, 0)] = tr[at(t, 0)] + b;
    for (let j = 1; j <= J; j++) {
      const fica = tr[at(t, j)] + b, avanca = tr[at(t, j - 1)] + em[t * C + tokens[j - 1]];
      tr[at(t + 1, j)] = fica > avanca ? fica : avanca;
    }
  }
  if (tr[at(T, J)] <= NEG / 2) return null;
  // para trás: para cada letra, em que tramas foi dita
  const fr = Array.from({ length: J }, () => [Infinity, -1]);
  let j = J;
  for (let t = T; t > 0 && j > 0; t--) {
    const avanca = tr[at(t - 1, j - 1)] + em[(t - 1) * C + tokens[j - 1]];
    const fica = tr[at(t - 1, j)] + em[(t - 1) * C];
    if (avanca >= fica) { const f = fr[j - 1]; f[0] = Math.min(f[0], t - 1); f[1] = Math.max(f[1], t - 1); j--; }
    else if (j <= J && fr[j - 1] && fr[j - 1][1] >= 0) { /* vazio depois da letra j */ }
  }
  return j === 0 ? fr : null;
}

// o alinhador às vezes estica uma palavra por um silêncio (ex.: "All" a começar 0,7 s antes, no fim da palavra anterior).
// Se dentro da palavra houver ≥ 0,2 s de silêncio (35 dB abaixo do pico), fica só o troço com mais som.
// As oclusivas (p, t, k) calam-se menos de 0,1 s, por isso não se cortam.
function aparar(palavras, audio) {
  const H = SR / 100, n = Math.floor(audio.length / H), db = new Float32Array(n);
  for (let i = 0; i < n; i++) { let e = 0; for (let k = i * H; k < (i + 1) * H; k++) e += audio[k] * audio[k]; db[i] = 10 * Math.log10(e / H + 1e-10); }
  const ord = Float32Array.from(db).sort(), p95 = ord[Math.floor(0.95 * (n - 1))] ?? -20;
  for (const w of palavras) {
    const a = Math.floor(w.start * 100), b = Math.min(n, Math.ceil(w.end * 100));
    if (b - a < 25) continue;
    let pico = -Infinity; for (let i = a; i < b; i++) pico = Math.max(pico, db[i]);
    const lim = Math.max(pico - 35, p95 - 30), ilhas = [];
    let cur = null, cala = 0;
    for (let i = a; i < b; i++) {
      if (db[i] >= lim) { if (!cur || cala >= 20) { cur = { i0: i, i1: i, e: 0 }; ilhas.push(cur); } cur.i1 = i; cur.e += 10 ** (db[i] / 10); cala = 0; }
      else cala++;
    }
    if (ilhas.length < 2) continue;
    const m = ilhas.reduce((x, y) => (y.e > x.e ? y : x));
    w.start = +Math.max(w.start, m.i0 / 100).toFixed(3); w.end = +Math.min(w.end, (m.i1 + 1) / 100).toFixed(3);
  }
}

function logSoftmax(dados, T, C) {
  const out = new Float32Array(T * C);
  for (let t = 0; t < T; t++) {
    let m = -Infinity; for (let c = 0; c < C; c++) m = Math.max(m, dados[t * C + c]);
    let s = 0; for (let c = 0; c < C; c++) s += Math.exp(dados[t * C + c] - m);
    const l = m + Math.log(s); for (let c = 0; c < C; c++) out[t * C + c] = dados[t * C + c] - l;
  }
  return out;
}

// palavras: [{word, start, end}] → mesmas palavras com start/end alinhados (as que não se alinham ficam como estavam)
export async function alinharPalavras(tf, audio, palavras, idioma, aoProgresso = () => {}, cancelado = () => false) {
  const cfg = ALINHADORES[idioma];
  if (!cfg || !palavras.length) return { palavras, alinhadas: 0 };
  const proc = await tf.AutoFeatureExtractor.from_pretrained(cfg.repo);
  const modelo = await tf.AutoModelForCTC.from_pretrained(cfg.repo, { dtype: cfg.dtype });
  const V = {}; [...cfg.letras].forEach((ch, i) => { if (i > 3) V[ch] = i; });
  const id = ch => V[ch];
  const dur = audio.length / SR, out = palavras.map(w => ({ ...w }));
  const B = blocos(palavras, dur);
  let feitas = 0;
  for (let k = 0; k < B.length; k++) {
    if (cancelado()) throw new Error('cancelado');
    const c = B[k];
    // letras do texto que o modelo conhece; | entre palavras
    const tokens = [], dono = [];
    for (let i = c.i0; i <= c.i1; i++) {
      let t = out[i].word.normalize('NFC');
      t = cfg.maiusculas ? t.toUpperCase() : t.toLowerCase();
      if (tokens.length && id('|') != null) { tokens.push(id('|')); dono.push(-1); }
      for (const ch of t) { const v = id(ch); if (v != null && ch !== '|') { tokens.push(v); dono.push(i); } }
    }
    if (!tokens.length) continue;
    const pedaco = audio.subarray(Math.floor(c.s * SR), Math.ceil(c.e * SR));
    if (pedaco.length < SR * 0.1) continue;
    const ent = await proc(pedaco);
    const { logits } = await modelo(ent);
    const [, T, C] = logits.dims;
    if (T < tokens.length) continue;
    const em = logSoftmax(logits.data, T, C);
    const fr = caminho(em, T, C, tokens);
    if (!fr) continue;
    const passo = pedaco.length / SR / T;
    const lim = {};
    fr.forEach(([a, b], j) => { const i = dono[j]; if (i < 0 || b < 0) return; const L = lim[i] || (lim[i] = [Infinity, -1]); L[0] = Math.min(L[0], a); L[1] = Math.max(L[1], b); });
    for (const [i, [a, b]] of Object.entries(lim)) {
      out[i].start = Math.round((c.s + a * passo) * 1000) / 1000;
      out[i].end = Math.round((c.s + (b + 1) * passo) * 1000) / 1000;
      out[i].alinhada = true; feitas++;
    }
    aoProgresso((k + 1) / B.length);
  }
  await modelo.dispose?.();
  aparar(out, audio);
  return { palavras: out, alinhadas: feitas, modelo: cfg.repo };
}
