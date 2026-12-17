// O que este browser e este sítio deixam fazer.
const ua = navigator.userAgent;
const artefacto = !!(window.claude) || /claude(usercontent)?\.(ai|com)$/.test(location.hostname);
const safari = /Safari\//.test(ua) && !/Chrome\/|Chromium\/|Edg\/|Firefox\/|FxiOS|CriOS|EdgiOS/.test(ua);
const webgpu = 'gpu' in navigator;
const isolado = !!window.crossOriginIsolated;
export const CAPACIDADES = Object.freeze({
  artefacto, safari, webgpu, isolado,
  podeAnalisar: false, // Parte B: liga-se quando a análise no browser existir (endereço próprio)
  podeExportar: !safari,
});
