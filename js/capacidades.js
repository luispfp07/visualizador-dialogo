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
  podeExportar: !safari,
});
