// O que este browser e este sítio deixam fazer.
const ua = navigator.userAgent;
const artefacto = !!(window.claude) || /claude(usercontent)?\.(ai|com)$/.test(location.hostname);
const safari = /Safari\//.test(ua) && !/Chrome\/|Chromium\/|Edg\/|Firefox\/|FxiOS|CriOS|EdgiOS/.test(ua);
const webgpu = 'gpu' in navigator;
const isolado = !!window.crossOriginIsolated;
export const CAPACIDADES = Object.freeze({
  artefacto, safari, webgpu, isolado,
  // a análise descarrega modelos de outro sítio e usa service workers: não dá dentro do artefacto
  podeAnalisar: !artefacto && typeof Worker !== 'undefined' && 'caches' in window && typeof OfflineAudioContext !== 'undefined',
});

// Exportar precisa de ler de volta um canvas onde se desenhou HTML dentro de um SVG. Os Safari antigos não deixam;
// os recentes deixam, mas ignoram a posição do foreignObject e a escala do viewBox em tudo o que tenha "position".
// Experimenta-se, em vez de adivinhar pelo nome do browser. Devolve quantos fotogramas cabem numa imagem:
// 16 (tudo certo), 1 (um de cada vez, com a escala em CSS) ou 0 (não dá para exportar).
let lote = null;
export const fotogramasPorImagem = () => lote ??= (async () => {
  const caixa = (y, cor) => `<foreignObject x="0" y="${y}" width="10" height="10"><div xmlns="http://www.w3.org/1999/xhtml" style="position:relative;width:10px;height:10px;overflow:hidden"><div style="position:absolute;inset:0;background:${cor}"></div></div></foreignObject>`;
  const umSo = '<foreignObject width="20" height="20"><div xmlns="http://www.w3.org/1999/xhtml" style="position:relative;width:10px;height:10px;overflow:hidden;transform-origin:0 0;transform:scale(2,2)"><div style="position:absolute;inset:0;background:#f00"></div></div></foreignObject>';
  const ver = async (n, partes, vb = `viewBox="0 0 10 ${10 * n}"`) => {
    const img = new Image(); img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="20" height="${20 * n}" ${vb}>${partes}</svg>`);
    await img.decode();
    const c = document.createElement('canvas'); c.width = 20; c.height = 20 * n; const x = c.getContext('2d'); x.drawImage(img, 0, 0);
    return Array.from({ length: n }, (_, k) => [...x.getImageData(15, 20 * k + 15, 1, 1).data]);
  };
  try {
    const [a, b] = await ver(2, caixa(0, '#f00') + caixa(10, '#00f'));
    if (a[0] > 200 && a[2] < 50 && b[2] > 200 && b[0] < 50) return 16;
    const [u] = await ver(1, umSo, '');
    return u[0] > 200 && u[3] > 200 ? 1 : 0;
  } catch { return 0; }
})();
