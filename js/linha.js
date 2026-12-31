// Linha do tempo: a onda do som, uma pista por voz e cada palavra como uma barra (altura = força com que foi dita).
// Clicar escolhe a frase; arrastar move-a; arrastar uma ponta muda o início ou o fim. Em Exportar, as pegas marcam o intervalo.
// Tudo o que aqui se faz com o rato também se faz com o teclado: slider do tempo, campos "Tempo" da frase, "De" e "Até".
import * as C from './correcoes.js';

const $ = id => document.getElementById(id);
const FAMILIA = { A: 'laranja', B: 'lilas', C: 'menta', D: 'menta', E: 'menta', F: 'lilas', G: 'laranja', H: 'lilas', I: 'laranja' };
const REGUA = 22, PEGA = 7, seg = t => t.toFixed(1).replace('.', ',');

export function iniciarLinha(app) {
  const caixa = $('linha'), cv = $('linha-cv'), ctx = cv.getContext('2d'), dica = $('linha-dica');
  const css = getComputedStyle(document.documentElement), cor = n => css.getPropertyValue(n).trim();
  const COR = { fundo: cor('--cor-linha-fundo'), regua: cor('--cor-camara-texto-secundario'), risco: cor('--cor-camara-linha'), onda: cor('--cor-linha-onda'), agora: cor('--cor-camara-texto'), sobre: cor('--p-tinta-900'), revisao: cor('--cor-linha-duvida') };
  const corVoz = v => cor(`--cor-voz-${FAMILIA[v] || 'laranja'}`);
  let W = 0, H = 0, pps = 0, t0 = 0, vozes = [], cores = {}, comDuvida = new Set(), pega = null, sujo = true, ultimoT = -1, onda = null, sobre = null;

  const ativa = () => app.dialogo && app.passo !== 'carregar' && app.passo !== 'analisar' && W > 0;
  const dur = () => Math.max(1, app.duracao());
  const minimo = () => W / (dur() * 1.02), X = t => (t - t0) * pps, T = x => t0 + x / pps;
  let porAbrir = false; // a cena abriu com a linha escondida: o zoom inicial faz-se quando ela aparecer
  const prender = () => { if (!W) return; pps = Math.max(minimo(), Math.min(400, pps || 0)); t0 = Math.max(0, Math.min(t0, dur() * 1.02 - W / pps)); };
  const pintar = () => { sujo = true; };
  const yVoz = v => { const alt = altPista(); return REGUA + 4 + vozes.indexOf(v) * alt; }, altPista = () => (H - REGUA - 8) / Math.max(1, vozes.length);

  function abrirZoom() { porAbrir = false; t0 = 0; pps = dur() > 60 ? W / 30 : 0; } // cenas longas abrem com 30 s à vista
  function medir() {
    const r = cv.parentElement.getBoundingClientRect(), d = Math.min(3, devicePixelRatio || 1); if (!r.width) { W = 0; return; }
    const cheia = !W || pps <= minimo() * 1.001; W = r.width; H = cv.parentElement.clientHeight;
    cv.width = Math.round(W * d); cv.height = Math.round(H * d); ctx.setTransform(d, 0, 0, d, 0, 0); if (porAbrir) abrirZoom(); else if (cheia) pps = 0; prender(); pintar();
  }
  new ResizeObserver(medir).observe(cv.parentElement);

  // o texto que não cabe acaba em reticências, em vez de ser cortado a meio de uma letra
  function encurtar(s, max) { if (ctx.measureText(s).width <= max) return s; let a = 0, b = s.length; while (a < b) { const m = (a + b + 1) >> 1; if (ctx.measureText(s.slice(0, m).trimEnd() + '…').width <= max) a = m; else b = m - 1; } return a ? s.slice(0, a).trimEnd() + '…' : ''; }
  function desenhar() {
    ctx.fillStyle = COR.fundo; ctx.fillRect(0, 0, W, H);
    // régua
    const passo = [0.1, 0.5, 1, 2, 5, 10, 15, 30, 60, 120, 300].find(p => p * pps >= 64) || 600;
    ctx.font = '12px "Atkinson Hyperlegible Next",system-ui,sans-serif'; ctx.textBaseline = 'middle'; ctx.fillStyle = COR.regua; ctx.strokeStyle = COR.risco; ctx.lineWidth = 1; ctx.beginPath();
    for (let k = Math.ceil(t0 / passo); k * passo <= T(W); k++) { const t = k * passo, x = Math.round(X(t)) + 0.5; ctx.moveTo(x, REGUA - 6); ctx.lineTo(x, H); ctx.fillText(t >= 60 ? `${Math.floor(t / 60)}:${String(Math.round(t % 60)).padStart(2, '0')}` : passo < 1 ? seg(t) : `${Math.round(t)} s`, x + 4, REGUA / 2); }
    ctx.stroke();
    // onda do som, ao centro, por trás das pistas
    if (onda) {
      const meio = REGUA + (H - REGUA) / 2, amp = (H - REGUA) / 2 - 3; ctx.fillStyle = COR.onda; ctx.beginPath();
      for (let x = 0; x < W; x += 2) { const a = Math.floor(T(x) / onda.passo), b = Math.max(a + 1, Math.floor(T(x + 2) / onda.passo)); let m = 0; for (let i = Math.max(0, a); i < b && i < onda.v.length; i++) if (onda.v[i] > m) m = onda.v[i]; if (m > 0.01) ctx.rect(x, meio - m * amp, 1.4, m * amp * 2); }
      ctx.fill();
    }
    const alt = altPista() - 4;
    for (const f0 of app.dialogo.frases) {
      const arr = pega && pega.id === f0.id && pega.mexeu ? pega : null, a = arr ? arr.a : f0.inicio, b = arr ? arr.b : f0.fim;
      const x = X(a), w = Math.max(3, (b - a) * pps); if (x > W || x + w < 0) continue;
      const y = yVoz(f0.voz), sel = f0.id === app.sel, c = cores[f0.voz], k = (b - a) / Math.max(1e-6, f0.fim - f0.inicio);
      ctx.save(); ctx.beginPath(); ctx.roundRect(x, y, w, alt, 4); ctx.fillStyle = COR.fundo; ctx.fill(); ctx.globalAlpha = sel ? 1 : 0.3; ctx.fillStyle = c; ctx.fill(); ctx.globalAlpha = 1; ctx.clip();
      // palavras: barras a partir da base
      ctx.globalAlpha = sel ? 0.28 : 0.75; ctx.fillStyle = sel ? COR.sobre : c;
      for (const p of f0.palavras) { const px = X(a + (p.inicio - f0.inicio) * k), h = Math.max(2, alt * 0.55 * (p.intensidade ?? 0.5)); ctx.fillRect(px, y + alt - h, Math.max(1, (p.fim - p.inicio) * k * pps - 1), h); }
      ctx.globalAlpha = 1;
      if (w > 30 && alt >= 16) { ctx.fillStyle = sel ? COR.sobre : COR.agora; ctx.font = `${sel ? 700 : 500} 13px "Atkinson Hyperlegible Next",system-ui,sans-serif`; const tx = Math.max(x, 0) + 7, cabe = Math.min(x + w, W) - tx - 5; ctx.fillText(encurtar(f0.palavras.map(p => p.texto).join(' '), cabe), tx, y + Math.min(alt / 2, 13)); }
      ctx.restore();
      if (comDuvida.has(f0.id)) { ctx.fillStyle = COR.revisao; ctx.beginPath(); ctx.arc(Math.min(x + w - 6, x + Math.max(4, w - 6)), y + 6, 3, 0, 7); ctx.fill(); }
      if ((sel || sobre === f0.id) && app.passo === 'corrigir' && w > 24) { ctx.fillStyle = sel ? COR.sobre : COR.agora; ctx.fillRect(x + 2.5, y + alt * 0.3, 2, alt * 0.4); ctx.fillRect(x + w - 4.5, y + alt * 0.3, 2, alt * 0.4); }
    }
    // intervalo a exportar
    if (app.passo === 'exportar' && !app.emCartaz && app.intervalo) {
      const [a, b] = app.intervalo(), xa = X(a), xb = X(b);
      ctx.fillStyle = 'rgba(12,11,10,.68)'; ctx.fillRect(0, 0, xa, H); ctx.fillRect(xb, 0, W - xb, H);
      ctx.fillStyle = COR.agora; for (const [x, s] of [[xa, 1], [xb, -1]]) { ctx.fillRect(x - 1, 0, 2, H); ctx.beginPath(); ctx.roundRect(s > 0 ? x : x - 10, H / 2 - 14, 10, 28, 3); ctx.fill(); }
    }
    const xt = Math.round(X(app.t)); ctx.fillStyle = COR.agora; ctx.fillRect(xt - 1, 0, 2, H); ctx.beginPath(); ctx.moveTo(xt - 6, 0); ctx.lineTo(xt + 6, 0); ctx.lineTo(xt, 8); ctx.fill();
  }

  function alvo(x, y) {
    if (app.passo === 'exportar' && !app.emCartaz && app.intervalo) { const [a, b] = app.intervalo(); if (Math.abs(X(b) - x) < 11) return { tipo: 'ate' }; if (Math.abs(X(a) - x) < 11) return { tipo: 'de' }; }
    if (y < REGUA) return { tipo: 'tempo' };
    for (const f of [...app.dialogo.frases].reverse()) {
      const xa = X(f.inicio), xb = Math.max(xa + 3, X(f.fim)), yf = yVoz(f.voz);
      if (y < yf || y > yf + altPista() || x < xa - 3 || x > xb + 3) continue;
      const larg = xb - xa > 24 && app.passo === 'corrigir';
      return { tipo: larg && x < xa + PEGA ? 'ini' : larg && x > xb - PEGA ? 'fim' : 'frase', f };
    }
    return { tipo: 'tempo' };
  }
  const pos = e => { const r = cv.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  // cola às pontas das outras frases e ao tempo atual
  function colar(t, id) { let m = t, d = 7 / pps; for (const p of [app.t, 0, ...app.dialogo.frases.flatMap(f => f.id === id ? [] : [f.inicio, f.fim])]) if (Math.abs(p - t) < d) { d = Math.abs(p - t); m = p; } return m; }

  cv.addEventListener('pointerdown', e => {
    if (!ativa() || e.button) return; const [x, y] = pos(e), h = alvo(x, y); cv.setPointerCapture(e.pointerId);
    pega = { ...h, x0: x, id: h.f && h.f.id, a: h.f && h.f.inicio, b: h.f && h.f.fim, mexeu: false };
    if (h.tipo === 'tempo') { app.repetir = null; app.irPara(T(x), true); } pintar();
  });
  cv.addEventListener('pointermove', e => {
    if (!ativa()) return; const [x, y] = pos(e);
    if (!pega) { const h = alvo(x, y), n = h.f ? h.f.id : null; cv.style.cursor = { ini: 'ew-resize', fim: 'ew-resize', de: 'ew-resize', ate: 'ew-resize', frase: 'pointer' }[h.tipo] || 'text'; if (n !== sobre) { sobre = n; pintar(); } return; }
    if (pega.tipo === 'tempo') { app.arrastar(T(x)); return pintar(); }
    if (pega.tipo === 'de' || pega.tipo === 'ate') { app.definirIntervalo(pega.tipo, Math.max(0, Math.min(dur(), colar(T(x), null)))); return pintar(); }
    if (!pega.mexeu && Math.abs(x - pega.x0) < 4) return;
    if (app.passo !== 'corrigir') return;
    pega.mexeu = true; const f = pega.f, dx = (x - pega.x0) / pps;
    if (pega.tipo === 'ini') pega.a = Math.max(0, Math.min(f.fim - 0.1, colar(f.inicio + dx, f.id)));
    else if (pega.tipo === 'fim') pega.b = Math.max(f.inicio + 0.1, colar(f.fim + dx, f.id));
    else { const D = f.fim - f.inicio, a = colar(f.inicio + dx, f.id), z = colar(f.fim + dx, f.id) - D; pega.a = Math.max(0, Math.abs(a - f.inicio - dx) > 1e-9 ? a : z); pega.b = pega.a + D; }
    dica.textContent = `${seg(pega.a)} a ${seg(pega.b)} s`; dica.hidden = false; dica.style.left = Math.max(40, Math.min(W - 40, X((pega.a + pega.b) / 2))) + 'px'; pintar();
  });
  function largar(guardar) {
    const p = pega; pega = null; dica.hidden = true; if (!p) return; pintar();
    if (p.mexeu && guardar) { app.alterar(C.ajustarTempo(app.dialogo, p.id, p.a, p.b), p.tipo === 'frase' ? `frase movida para os ${seg(p.a)} s` : `frase de ${seg(p.a)} a ${seg(p.b)} s`); app.avisar('escolher', p.id); }
    else if (p.f && !p.mexeu && guardar) { app.avisar('escolher', p.id); if (!app.repetir) app.irPara(Math.max(p.f.inicio, Math.min(p.f.fim, T(p.x0))), true); }
  }
  cv.addEventListener('pointerup', () => largar(true)); cv.addEventListener('pointercancel', () => largar(false));
  cv.addEventListener('pointerleave', () => { if (sobre) { sobre = null; pintar(); } });
  addEventListener('keydown', e => { if (e.key === 'Escape' && pega) { e.preventDefault(); largar(false); } });

  function ampliar(k, x = X(app.t) >= 0 && X(app.t) <= W ? X(app.t) : W / 2) { const t = T(x); pps *= k; pps = Math.max(minimo(), Math.min(400, pps)); t0 = t - x / pps; prender(); pintar(); }
  cv.addEventListener('wheel', e => {
    if (!ativa()) return; e.preventDefault();
    if (e.ctrlKey || e.metaKey) ampliar(Math.exp(-e.deltaY * 0.01), pos(e)[0]);
    else { t0 += (Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY) / pps; prender(); pintar(); }
  }, { passive: false });
  $('linha-mais').addEventListener('click', () => ampliar(1.6)); $('linha-menos').addEventListener('click', () => ampliar(1 / 1.6));
  $('linha-toda').addEventListener('click', () => { pps = 0; t0 = 0; prender(); pintar(); });

  function mostrarFrase(id) { const f = app.dialogo && app.dialogo.frases.find(x => x.id === id); if (f && W && (X(f.inicio) < 0 || X(f.fim) > W)) { t0 = f.inicio - W / pps * 0.25; prender(); } pintar(); }
  function dados(novo) {
    const d = app.dialogo; if (!d) return; vozes = [...new Set(d.frases.map(f => f.voz))].sort(); cores = Object.fromEntries(vozes.map(v => [v, corVoz(v)])); comDuvida = new Set(C.duvidas(d).map(x => x.idFrase));
    // sem o som do vídeo, serve o volume que a análise guardou no .json
    onda = app.onda || (d.onda && Array.isArray(d.onda.volume) ? { passo: d.onda.passo, v: d.onda.volume.map(x => (x || 0) / 100) } : null);
    if (novo) { porAbrir = true; if (W) abrirZoom(); } prender(); pintar();
  }
  app.ouvir((tipo, dado) => {
    if (tipo === 'aberto') dados(true);
    if (tipo === 'dialogo' || tipo === 'onda') dados(false);
    if (tipo === 'passo') { caixa.hidden = !app.dialogo || dado === 'carregar' || dado === 'analisar'; medir(); }
    if (tipo === 'sel') mostrarFrase(dado);
    if (tipo === 'intervalo') pintar();
  });
  (function quadro() {
    if (ativa() && !app.ocupado) {
      if (app.t !== ultimoT) { ultimoT = app.t; sujo = true; const x = X(app.t); if (app.aTocar && !pega && (x > W * 0.92 || x < 0)) { t0 = app.t - W / pps * 0.1; prender(); } }
      if (sujo) { sujo = false; desenhar(); }
    }
    requestAnimationFrame(quadro);
  })();
}
