// Exportar vídeo: .mov transparente (ProRes 4444) para o editor, e .mp4 já com o vídeo e o som, pronto a publicar.
import { procurarFotograma } from './procurar.js';
import { percorrer } from './fotogramas.js';
import { criarProRes } from './prores.js';
import { escreverContentor } from './contentor.js';
import { descodificar } from '../som.js';
import { desenharLegenda, legendaEm } from '../legenda.js';

export async function exportarMov(motor, op) {
  const { OW, OH, fps } = op, codificar = criarProRes(OW, OH), amostras = [];
  const ok = await percorrer(motor, op, (cv, ctx, _, repetida) => {
    if (repetida) { amostras.push({ ...amostras.at(-1) }); return; }
    const d = codificar(ctx.getImageData(0, 0, OW, OH).data);
    amostras.push({ dados: new Blob([d]), tam: d.length, dur: 1, chave: true }); // em Blob, o browser pode passá-lo para o disco
  });
  return ok ? { ficheiro: escreverContentor([{ codec: 'prores', W: OW, H: OH, escala: fps, amostras }], { mov: true }), n: amostras.length } : null;
}

// H.264: o nível sobe com o tamanho; o High dá a melhor imagem, o Main e o Baseline ficam de reserva
async function configurar(OW, OH, fps) {
  const mbs = Math.ceil(OW / 16) * Math.ceil(OH / 16), nivel = mbs > 8704 || mbs * fps > 522240 ? '34' : mbs > 8192 || mbs * fps > 245760 ? '33' : '2a';
  for (const perfil of ['6400', '4d00', '42e0']) for (const nv of [nivel, '34']) {
    const c = { codec: `avc1.${perfil}${nv}`, width: OW, height: OH, framerate: fps, bitrate: Math.round(Math.min(60e6, Math.max(4e6, OW * OH * fps * 0.16))), avc: { format: 'avc' }, latencyMode: 'quality' };
    try { if ((await VideoEncoder.isConfigSupported(c)).supported) return c; } catch { /* experimenta o seguinte */ }
  }
  return null;
}
const AAC = { codec: 'mp4a.40.2', sampleRate: 48000, numberOfChannels: 2, bitrate: 192000 };
export async function capacidadesMp4() {
  if (typeof VideoEncoder === 'undefined') return { video: false, som: false };
  let som = false; try { som = typeof AudioEncoder !== 'undefined' && !!(await AudioEncoder.isConfigSupported(AAC)).supported; } catch { /* sem AAC */ }
  return { video: !!(await configurar(1080, 1350, 25)), som };
}

// Cada codificador AAC põe umas amostras de arranque antes do som (2112 no da Apple, 1024 ou 2048 noutros): sem as descontar,
// a fala saía ~44 ms atrasada em relação à boca. Mede-se com um estalido: onde entra e onde sai.
let arranque = null;
async function medirArranque() {
  if (arranque != null) return arranque;
  const EM = 9600, N = 19200; let pico = 0, onde = -1, lidas = 0;
  try {
    const pedacos = []; let config = null;
    const e = new AudioEncoder({ output: (c, m) => { if (m && m.decoderConfig) config = m.decoderConfig; pedacos.push(c); }, error() {} }); e.configure(AAC);
    const d = new Float32Array(N * 2); for (let i = 0; i < 24; i++) d[EM + i] = d[N + EM + i] = Math.cos((i - 12) * 0.7) * (1 - Math.abs(i - 12) / 12);
    const a = new AudioData({ format: 'f32-planar', sampleRate: AAC.sampleRate, numberOfFrames: N, numberOfChannels: 2, timestamp: 0, data: d }); e.encode(a); a.close(); await e.flush(); e.close();
    const dec = new AudioDecoder({ output: s => { const x = new Float32Array(s.numberOfFrames); s.copyTo(x, { planeIndex: 0, format: 'f32-planar' }); x.forEach((v, i) => { if (Math.abs(v) > pico) { pico = Math.abs(v); onde = lidas + i; } }); lidas += s.numberOfFrames; s.close(); }, error() {} });
    dec.configure(config); pedacos.forEach(p => dec.decode(p)); await dec.flush(); dec.close();
  } catch { /* sem descodificador: fica o valor mais comum */ }
  const m = onde - EM - 12; return arranque = pico > 0.1 && m >= 0 && m < 6000 ? m : 1024;
}

async function codificarSom(ficheiro, t0, t1) {
  const b = await descodificar(ficheiro, AAC.sampleRate); if (!b) return null;
  const de = Math.round(t0 * AAC.sampleRate), n = Math.round((t1 - t0) * AAC.sampleRate), c0 = b.getChannelData(0), c1 = b.numberOfChannels > 1 ? b.getChannelData(1) : c0;
  if (de >= c0.length) return null;
  const amostras = []; let descricao = null, erro = null;
  const enc = new AudioEncoder({ output: (c, m) => { if (m && m.decoderConfig && m.decoderConfig.description) descricao = new Uint8Array(m.decoderConfig.description.slice ? m.decoderConfig.description.slice(0) : m.decoderConfig.description); const d = new Uint8Array(c.byteLength); c.copyTo(d); amostras.push({ dados: d, tam: d.length, dur: 1024, chave: true }); }, error: e => { erro = e; } });
  enc.configure(AAC);
  const BLOCO = 48000;
  for (let i = 0; i < n && !erro; i += BLOCO) {
    const m = Math.min(BLOCO, n - i), d = new Float32Array(m * 2); d.set(c0.subarray(de + i, de + i + m)); d.set(c1.subarray(de + i, de + i + m), m);
    const a = new AudioData({ format: 'f32-planar', sampleRate: AAC.sampleRate, numberOfFrames: m, numberOfChannels: 2, timestamp: Math.round(i / AAC.sampleRate * 1e6), data: d });
    enc.encode(a); a.close();
    while (enc.encodeQueueSize > 20) await new Promise(r => setTimeout(r, 2));
  }
  await enc.flush(); enc.close(); if (erro) throw erro;
  if (!amostras.length || !descricao) return null;
  const saltar = await medirArranque();
  return { codec: 'aac', saltar, ouvir: Math.min(n, amostras.length * 1024 - saltar), escala: AAC.sampleRate, canais: 2, debito: AAC.bitrate, descricao, amostras };
}

/** op: o de `percorrer` + {video: ficheiro|null, comImagem, fundo, comSom, comparar?: diálogo}.
 *  Com `comparar`, saem duas imagens: a cena com uma legenda normal e, ao lado (ou por baixo, se for deitada), a mesma cena com a letra. */
export async function exportarMp4(motor, op) {
  const { OW, OH, fps, t0, t1, fundo, comparar } = op, dx = comparar && OW <= OH ? OW : 0, dy = comparar && !dx ? OH : 0, TW = OW + dx, TH = OH + dy, cfg = await configurar(TW, TH, fps);
  if (!cfg) throw new Error('este browser não consegue gravar vídeo neste tamanho. Experimenta 1080 px');
  let v = null, url = null;
  if (op.video && op.comImagem) {
    v = document.createElement('video'); v.muted = true; v.playsInline = true; v.preload = 'auto'; url = URL.createObjectURL(op.video); v.src = url;
    await new Promise((res, rej) => { v.onloadeddata = res; v.onerror = () => rej(new Error('não consegui voltar a ler o vídeo')); });
    if (!v.videoWidth) v = null;
  }
  const cv = document.createElement('canvas'); cv.width = TW; cv.height = TH; const ctx = cv.getContext('2d', { alpha: false });
  const amostras = []; let descricao = null, erro = null;
  const enc = new VideoEncoder({ output: (c, m) => { if (m && m.decoderConfig && m.decoderConfig.description) { const d = m.decoderConfig.description; descricao = new Uint8Array(ArrayBuffer.isView(d) ? d.buffer.slice(d.byteOffset, d.byteOffset + d.byteLength) : d.slice(0)); }
    const d = new Uint8Array(c.byteLength); c.copyTo(d); amostras.push({ dados: new Blob([d]), tam: d.length, dur: 1, chave: c.type === 'key', q: Math.round(c.timestamp * fps / 1e6) }); }, error: e => { erro = e; } });
  try {
    enc.configure(cfg);
    const ok = await percorrer(motor, op, async (letra, _, i) => {
      if (erro) throw erro;
      ctx.fillStyle = fundo; ctx.fillRect(0, 0, TW, TH);
      if (v) {
        await procurarFotograma(v, Math.min(Math.max(0, v.duration - 0.01), t0 + (i + 0.25) / fps)); // um pouco dentro do fotograma, para não cair no anterior
        const k = Math.max(OW / v.videoWidth, OH / v.videoHeight); const sw = OW / k, sh = OH / k; for (const m of comparar ? [0, 1] : [0]) ctx.drawImage(v, (v.videoWidth - sw) / 2, (v.videoHeight - sh) / 2, sw, sh, m * dx, m * dy, OW, OH);
      }
      ctx.drawImage(letra, dx, dy);
      if (comparar) desenharLegenda(ctx, OW, OH, legendaEm(comparar, t0 + i / fps));
      const f = new VideoFrame(cv, { timestamp: Math.round(i * 1e6 / fps), duration: Math.round(1e6 / fps) });
      enc.encode(f, { keyFrame: i % (fps * 2) === 0 }); f.close();
      while (enc.encodeQueueSize > 6 && !erro) await new Promise(r => setTimeout(r, 2));
    });
    if (!ok) return null;
    await enc.flush(); if (erro) throw erro;
    amostras.forEach((a, i) => { a.desvio = a.q - i; }); // se o codificador trocar a ordem, a hora de mostrar corrige-se aqui
    const faixas = [{ codec: 'h264', W: TW, H: TH, escala: fps, amostras, descricao }], n = amostras.length;
    const som = op.comSom && op.video ? await codificarSom(op.video, t0, t0 + n / fps) : null;
    if (som) faixas.push(som);
    return { ficheiro: escreverContentor(faixas), n, som: !!som };
  } finally { if (enc.state !== 'closed') enc.close(); if (url) { if (v) v.removeAttribute('src'); URL.revokeObjectURL(url); } }
}
