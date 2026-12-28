// Na app no endereço próprio (GitHub Pages), a análise precisa de "isolamento" (vários fios no WebAssembly).
// O GitHub Pages não deixa pôr os cabeçalhos certos, por isso um service worker (coi-serviceworker) põe-nos
// e recarrega a página uma vez. No artefacto do Claude não faz nada.
(function () {
  var artefacto = !!window.claude || /claude(usercontent)?\.(ai|com)$/.test(location.hostname);
  if (artefacto || window.crossOriginIsolated || !('serviceWorker' in navigator) || !window.isSecureContext) return;
  window.coi = { quiet: true };
  var s = document.createElement('script'); s.src = 'coi-serviceworker.min.js'; document.head.appendChild(s);
})();
