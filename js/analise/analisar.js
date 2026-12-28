// Lado da página: lê o som do vídeo e entrega-o ao trabalhador da análise.
export async function lerSom(ficheiro) {
  const buf = await ficheiro.arrayBuffer();
  const ctx = new OfflineAudioContext(2, 1, 44100); // decodeAudioData já reamostra para 44,1 kHz
  let ab;
  try { ab = await ctx.decodeAudioData(buf); }
  catch { throw new Error('Este browser não consegue ler o som deste vídeo. Experimenta um .mp4 (H.264 + AAC).'); }
  const l = ab.getChannelData(0).slice(), r = ab.numberOfChannels > 1 ? ab.getChannelData(1).slice() : l.slice();
  return { l, r, duracao: ab.duration };
}

/** Corre a análise num trabalhador. Devolve {promessa, cancelar}. */
export function analisarSom(som, opcoes, aoAviso) {
  const w = new Worker(new URL('./trabalhador.js', import.meta.url), { type: 'module' });
  let rejeitar;
  const promessa = new Promise((res, rej) => {
    rejeitar = rej;
    w.onmessage = ({ data: m }) => {
      if (m.tipo === 'feito') { w.terminate(); res(m.dialogo); }
      else if (m.tipo === 'erro') { w.terminate(); rej(new Error(m.mensagem)); }
      else aoAviso(m);
    };
    w.onerror = e => { w.terminate(); rej(new Error(e.message || 'A análise parou com um erro.')); };
    const l = som.l.slice(), r = som.r.slice(); // cópias: o vídeo continua a precisar do original
    w.postMessage({ tipo: 'analisar', l, r, ...opcoes }, [l.buffer, r.buffer]);
  });
  return { promessa, cancelar: () => { w.terminate(); rejeitar(new DOMException('cancelado', 'AbortError')); } };
}
