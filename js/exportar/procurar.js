// Levar um elemento de vídeo exatamente ao fotograma de um dado instante.
const procurar = (v, t) => new Promise(res => {
  if (Math.abs(v.currentTime - t) < 1e-4 && v.readyState >= 2) return res();
  let feito = false; const fim = () => { if (!feito) { feito = true; v.removeEventListener('seeked', fim); clearTimeout(k); res(); } }, k = setTimeout(fim, 4000);
  v.addEventListener('seeked', fim); v.currentTime = t;
});

// O Chrome, ao procurar a segunda metade de um fotograma que vem antes de um fotograma-chave, mostra já o fotograma-chave.
// O tempo do que ficou no ecrã diz se isso aconteceu; nesse caso recua-se até sair o fotograma certo.
const tempoVisivel = v => { try { const f = new VideoFrame(v), t = f.timestamp / 1e6; f.close(); return t; } catch { return null; } };
export async function procurarFotograma(v, t, { ir = procurar, visivel = tempoVisivel } = {}) {
  await ir(v, t);
  for (let recuo = 0.004; recuo < 0.05; recuo *= 2) {
    const q = visivel(v); if (q == null || q <= t + 0.0005) return;
    await ir(v, Math.max(0, t - recuo));
  }
}
