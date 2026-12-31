// Chrome a sério, sem instalar nada: fala com o Chrome deste computador pelo protocolo dele (CDP).
// Precisa só do Node 22 ou mais recente e do Google Chrome. Outro sítio: CHROME=/caminho node testes/...
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { createReadStream, existsSync, mkdtempSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

export const RAIZ = fileURLToPath(new URL('../../', import.meta.url));
const TIPOS = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.wasm': 'application/wasm', '.png': 'image/png' };
const SITIOS = [process.env.CHROME, '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium', 'C:/Program Files/Google/Chrome/Application/chrome.exe'];

function servir(raiz) {
  return new Promise(res => {
    const s = createServer((q, r) => {
      const f = join(raiz, normalize(decodeURIComponent(new URL(q.url, 'http://x').pathname)).replace(/^([/\\]*\.\.)+/, '')), g = existsSync(f) && statSync(f).isDirectory() ? join(f, 'index.html') : f;
      if (!existsSync(g)) { r.writeHead(404); return r.end(); }
      r.writeHead(200, { 'Content-Type': TIPOS[extname(g)] || 'application/octet-stream', 'Cross-Origin-Opener-Policy': 'same-origin', 'Cross-Origin-Embedder-Policy': 'credentialless', 'Cache-Control': 'no-cache' });
      createReadStream(g).pipe(r);
    }).listen(0, '127.0.0.1', () => res(s));
  });
}

/** Abre a app numa janela invisível. `ev(fn, ...args)` corre `fn` na página e devolve o resultado (JSON). */
export async function abrirApp({ raiz = RAIZ, caminho = 'index.html', w = 1440, h = 900, escala = 1, menosMovimento = false } = {}) {
  const exe = SITIOS.find(x => x && existsSync(x)); if (!exe) throw new Error('Não encontrei o Google Chrome. Indica-o com CHROME=/caminho.');
  const srv = await servir(raiz), perfil = mkdtempSync(join(tmpdir(), 'dialogo-')), url = `http://127.0.0.1:${srv.address().port}/${caminho}`;
  const proc = spawn(exe, ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${perfil}`, '--no-first-run', '--no-default-browser-check', '--mute-audio', '--autoplay-policy=no-user-gesture-required', '--hide-scrollbars', 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });
  const ws = new WebSocket(await new Promise((res, rej) => { let t = ''; proc.stderr.on('data', d => { t += d; const m = t.match(/ws:\/\/\S+/); if (m) res(m[0]); }); proc.on('exit', () => rej(new Error('o Chrome fechou-se: ' + t.slice(-400)))); }));
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  // em modo invisível, o Chrome pode fechar-se sozinho ao fim de ~30 s (acorda o atualizador): cada parte dos testes tem de ser mais curta do que isso
  let n = 0; const espera = new Map(), erros = [];
  ws.onclose = () => { for (const p of espera.values()) p.rej(new Error('o Chrome fechou-se a meio do teste')); espera.clear(); };
  ws.onmessage = m => {
    const d = JSON.parse(m.data);
    if (d.id) { const p = espera.get(d.id); espera.delete(d.id); d.error ? p.rej(new Error(d.error.message)) : p.res(d.result); }
    else if (d.method === 'Runtime.exceptionThrown') { const x = d.params.exceptionDetails; erros.push(x.exception?.description || x.text); }
  };
  const cmd = (method, params = {}, sessionId) => new Promise((res, rej) => { const id = ++n; espera.set(id, { res, rej }); ws.send(JSON.stringify({ id, method, params, sessionId })); });
  // as descargas ficam na pasta temporária do teste; sem isto iam para a pasta Descargas a sério, e a partir da segunda o Chrome ficava à espera de uma autorização
  await cmd('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: join(perfil, 'descargas') });
  const { targetId } = await cmd('Target.createTarget', { url: 'about:blank' }), { sessionId } = await cmd('Target.attachToTarget', { targetId, flatten: true });
  const c = (m, p) => cmd(m, p, sessionId);
  await c('Runtime.enable'); await c('Page.enable');
  const tamanho = (W, H) => c('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: escala, mobile: false });
  await tamanho(w, h);
  if (menosMovimento) await c('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
  const ev = async (fn, ...args) => {
    const r = await c('Runtime.evaluate', { expression: typeof fn === 'string' ? fn : `(${fn})(...${JSON.stringify(args)})`, awaitPromise: true, returnByValue: true, userGesture: true });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
    return r.result.value;
  };
  const ate = async (fn, ms = 20000, ...args) => { const t = Date.now(); for (;;) { const v = await ev(fn, ...args).catch(() => null); if (v) return v; if (Date.now() - t > ms) throw new Error('passou o tempo à espera de ' + fn); await new Promise(r => setTimeout(r, 60)); } };
  const foto = async (f, clip) => { const { data } = await c('Page.captureScreenshot', { format: 'png', ...(clip ? { clip: { scale: 1, ...clip } } : {}) }), b = Buffer.from(data, 'base64'); if (f) writeFileSync(f, b); return b; };
  const tecla = async (key, extra = {}) => { const p = { key, code: extra.code || (key.length === 1 ? 'Key' + key.toUpperCase() : key), windowsVirtualKeyCode: extra.vk || key.toUpperCase().charCodeAt(0), ...extra }; await c('Input.dispatchKeyEvent', { type: 'keyDown', ...(key.length === 1 ? { text: key } : {}), ...p }); await c('Input.dispatchKeyEvent', { type: 'keyUp', ...p }); };
  await c('Page.navigate', { url });
  return { ev, ate, foto, tecla, tamanho, cmd: c, erros, url,
    async fechar() { await cmd('Browser.close').catch(() => {}); ws.close(); srv.close(); srv.closeAllConnections?.(); await new Promise(r => { if (proc.exitCode != null) r(); else proc.on('exit', r); }); try { rmSync(perfil, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }); } catch { /* o Chrome ainda a largar ficheiros */ } } };
}
export const dormir = ms => new Promise(r => setTimeout(r, ms));
