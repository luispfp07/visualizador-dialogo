// O microfone: devolve pedaços de som a 16 kHz, mono. Sem ganho automático nem filtros do browser:
// eles igualam o que é dito baixo e o que é dito alto, e é essa diferença que queremos medir.
const CODIGO = `registerProcessor('captura', class extends AudioWorkletProcessor {
  constructor() { super(); this.b = new Float32Array(800); this.n = 0; }
  process(e) { const c = e[0]; if (!c.length) return true;
    for (let i = 0; i < c[0].length; i++) { this.b[this.n++] = c[0][i]; if (this.n === 800) { this.port.postMessage(this.b); this.b = new Float32Array(800); this.n = 0; } }
    return true; } });`;

export async function abrirMicrofone(aoSom) {
  const fluxo = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, autoGainControl: false, noiseSuppression: false, echoCancellation: false } });
  const ctx = new AudioContext({ sampleRate: 16000 });
  const url = URL.createObjectURL(new Blob([CODIGO], { type: 'text/javascript' }));
  try {
    await ctx.audioWorklet.addModule(url);
    const no = new AudioWorkletNode(ctx, 'captura', { numberOfOutputs: 0 });
    no.port.onmessage = e => aoSom(e.data);
    ctx.createMediaStreamSource(fluxo).connect(no);
    await ctx.resume();
  } catch (e) { fluxo.getTracks().forEach(t => t.stop()); ctx.close(); throw e; } finally { URL.revokeObjectURL(url); }
  return { nome: fluxo.getAudioTracks()[0].label, fechar() { fluxo.getTracks().forEach(t => t.stop()); return ctx.close(); } };
}
