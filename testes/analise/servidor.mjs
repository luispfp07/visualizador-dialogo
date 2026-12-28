// Servidor de teste com isolamento (COOP/COEP), como o GitHub Pages fica com o coi-serviceworker.
// Serve a app em / e os modelos (descarregados com huggingface_hub) em /models/.
// Uso: node testes/analise/servidor.mjs [porta] [pasta-dos-modelos]
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path';
const [porta = '8766', modelos = '/tmp/b/models'] = process.argv.slice(2);
const RAIZ = new URL('../../', import.meta.url).pathname;
const TIPOS = { '.js': 'text/javascript', '.mjs': 'text/javascript', '.wasm': 'application/wasm', '.html': 'text/html', '.json': 'application/json', '.css': 'text/css', '.woff2': 'font/woff2', '.py': 'text/plain', '.zip': 'application/zip', '.whl': 'application/zip', '.webm': 'video/webm', '.onnx': 'application/octet-stream' };
http.createServer((q, s) => {
  let u = decodeURIComponent(q.url.split('?')[0]);
  const f = u.startsWith('/models/') ? path.join(modelos, u.slice(8)) : path.join(RAIZ, u.endsWith('/') ? u + 'index.html' : u);
  fs.stat(f, (e, st) => {
    if (e || !st.isFile()) { s.writeHead(404); return s.end(); }
    const cab = { 'Content-Type': TIPOS[path.extname(f)] || 'application/octet-stream', 'Accept-Ranges': 'bytes',
      'Cross-Origin-Opener-Policy': 'same-origin', 'Cross-Origin-Embedder-Policy': 'require-corp', 'Cross-Origin-Resource-Policy': 'same-origin', 'Cache-Control': 'no-store' };
    // pedidos de um pedaço (o transformers.js pede bytes=0-0 para saber o tamanho, como no Hugging Face)
    const m = /^bytes=(\d+)-(\d*)$/.exec(q.headers.range || '');
    if (m) {
      const a = +m[1], b = Math.min(m[2] ? +m[2] : st.size - 1, st.size - 1);
      s.writeHead(206, { ...cab, 'Content-Length': b - a + 1, 'Content-Range': `bytes ${a}-${b}/${st.size}` });
      return fs.createReadStream(f, { start: a, end: b }).pipe(s);
    }
    s.writeHead(200, { ...cab, 'Content-Length': st.size });
    fs.createReadStream(f).pipe(s);
  });
}).listen(+porta, () => console.log('a servir em http://127.0.0.1:' + porta));
