// A app inteira no Chrome deste computador, sem instalar nada.
//   node testes/browser/app.mjs            corre todas as partes, em paralelo
//   node testes/browser/app.mjs exportar   corre só uma (interface, estreito, exportar, comparar, cartaz, fontes, vetores)
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { abrirApp, dormir } from './chrome.mjs';

const falhas = []; const ver = (nome, ok, extra = '') => { if (!ok) falhas.push(nome); console.log(`${ok ? 'ok   ' : 'FALHA'} ${nome}${extra !== '' ? ' · ' + extra : ''}`); };
const exemplo = async p => { await p.ate(() => !!window.__app && !!window.__app.montra); await p.ev(() => document.getElementById('exemplo').click()); await p.ate(() => !!window.__app.dialogo && window.__app.passo === 'corrigir'); await dormir(300);
  p.fechadoAoAbrir = await p.ev(() => document.getElementById('leitura').hidden); if (p.fechadoAoAbrir) await p.ev(() => window.__app.alternarLeitura()); await dormir(100); };
const passo = async (p, n) => { await p.ev(x => { location.hash = x; }, n); await p.ate(x => window.__app.passo === x, 5000, n); await dormir(250); };
// um vídeo pequeno com imagem a mudar, feito na própria página
const porVideo = p => p.ev(async () => {
  const c = Object.assign(document.createElement('canvas'), { width: 320, height: 400 }), x = c.getContext('2d'), r = new MediaRecorder(c.captureStream(25), { mimeType: 'video/webm' }), b = []; r.ondataavailable = e => b.push(e.data);
  const fim = new Promise(f => { r.onstop = f; }); r.start(); const t = performance.now();
  while (performance.now() - t < 2500) { x.fillStyle = `hsl(${(performance.now() - t) / 10},60%,35%)`; x.fillRect(0, 0, 320, 400); await new Promise(f => requestAnimationFrame(f)); }
  r.stop(); await fim; await window.__app.carregarVideo(new File(b, 'teste.webm', { type: 'video/webm' })); return window.__app.video.wh;
});
const exportar = (p, saida, { ate, tam = '720', limite = 40000 } = {}) => p.ev(async (s, a, tm, lim) => {
  const $ = i => document.getElementById(i), r = document.querySelector(`input[name=saida][value=${s}]`); if (r.disabled) return { erro: 'indisponível' }; r.click(); window.__ultimoFicheiro = null;
  $('exp-tamanho').value = tm; $('exp-tamanho').dispatchEvent(new Event('input')); if (a) { $('exp-ate').value = a; $('exp-ate').dispatchEvent(new Event('input')); }
  const t = performance.now(); $('exp-ir').click(); while (!window.__ultimoFicheiro) { if (performance.now() - t > lim) return { erro: 'não acabou: ' + $('exp-msg').textContent }; if (/falhou/.test($('exp-msg').textContent)) return { erro: $('exp-msg').textContent }; await new Promise(f => setTimeout(f, 30)); }
  const f = window.__ultimoFicheiro, ms = Math.round(performance.now() - t), h = new Uint8Array(await f.slice(0, 8).arrayBuffer()); while (window.__app.ocupado) await new Promise(f2 => setTimeout(f2, 20));
  let vid = null; if (/mp4/.test(f.type)) { const v = document.createElement('video'); v.muted = true; v.src = URL.createObjectURL(f); await new Promise((ok, mau) => { v.onloadeddata = ok; v.onerror = () => mau(new Error('o .mp4 não abre')); }); vid = [v.videoWidth, v.videoHeight, +v.duration.toFixed(2)]; }
  return { ms, bytes: f.size, tipo: f.type, h: String.fromCharCode(...h), vid };
}, saida, ate, tam, limite);

// a meio das falas (nas passagens, uma imagem sozinha não tem a frase que está a sair), cada imagem do .zip é comparada com a mesma imagem exportada sozinha (sem nenhuma antes que pudesse ser repetida)
const CONFERIR = async () => {
  const { exportarSequencia, fontesEmbutidas } = await import('/js/exportar/fotogramas.js'), a = window.__app, fontes = await fontesEmbutidas(a.fontes);
  const abrir = async f => { const b = await f.arrayBuffer(), d = new DataView(b), r = []; let o = 0; while (o + 30 < b.byteLength && d.getUint32(o, true) === 0x04034b50) { const n = d.getUint32(o + 18, true), l = d.getUint16(o + 26, true), e = d.getUint16(o + 28, true), nome = new TextDecoder().decode(new Uint8Array(b, o + 30, l)); if (/png$/.test(nome)) r.push(new Blob([new Uint8Array(b, o + 30 + l + e, n)], { type: 'image/png' })); o += 30 + l + e + n; } return r; };
  const px = async b => { const m = await createImageBitmap(b), c = new OffscreenCanvas(m.width, m.height), x = c.getContext('2d'); x.drawImage(m, 0, 0); return x.getImageData(0, 0, m.width, m.height).data; };
  const seq = window.__seq = await abrir(window.__ultimoFicheiro), maus = [], hs = new Set(); for (const b of seq) hs.add(b.size);
  for (const i of [14, 24, 33, 44, 84, 96, 109, 120]) {
    const z = await exportarSequencia(a.motor, { t0: i / 25, t1: (i + 1) / 25, fps: 25, OW: 720, OH: 900, base: 'x', fontes, leiaMe: () => '' }), [u, w] = [await px(seq[i]), await px((await abrir(z.ficheiro))[0])]; let n = 0, tinta = 0;
    for (let k = 3; k < u.length; k += 4) { if (Math.abs(u[k] - w[k]) > 64) n++; if (w[k] > 128) tinta++; } if (n > Math.max(200, tinta * 0.03)) maus.push([i, n, tinta]);
  }
  a.irPara(a.t, true); return { n: seq.length, diferentes: hs.size, maus };
};
const CONFERIR_MP4 = async () => {
  const v = document.createElement('video'); v.muted = true; v.src = URL.createObjectURL(window.__ultimoFicheiro); await new Promise(f => { v.onloadeddata = f; });
  const c = new OffscreenCanvas(180, 225), x = c.getContext('2d', { willReadFrequently: true }), ler = m => { x.fillStyle = '#0c0b0a'; x.fillRect(0, 0, 180, 225); x.drawImage(m, 0, 0, 180, 225); return x.getImageData(0, 0, 180, 225).data; }, dif = (a, b) => { let s = 0; for (let i = 0; i < a.length; i += 4) s += Math.abs(a[i] - b[i]); return +(s / (a.length / 4)).toFixed(2); }, r = [];
  for (const i of [14, 40, 78, 100, 147]) { v.currentTime = (i + 0.5) / 25; await new Promise(f => { v.onseeked = f; }); const q = ler(v); r.push({ i, igual: dif(q, ler(await createImageBitmap(window.__seq[i]))), outra: dif(q, ler(await createImageBitmap(window.__seq[(i + 60) % 150]))) }); }
  return r;
};

const PARTES = {
  async interface() {
    const p = await abrirApp(); await exemplo(p);
    ver('a cena de exemplo abre com 8 frases', await p.ev(() => document.querySelectorAll('.frase').length) === 8);
    ver('o porquê vem fechado ao abrir', p.fechadoAoAbrir);
    // a transcrição escreve-se como foi dita: o texto é o mesmo, e cada palavra tem os eixos do palco
    await p.ate(() => document.querySelectorAll('.pal:not(.com-forma)').length === 0);
    const fo = await p.ev(() => { const fs = window.__app.dialogo.frases, lis = [...document.querySelectorAll('.frase')], peso = (i, j) => +/"wght" ([\d.]+)/.exec(lis[i].querySelectorAll('.pal')[j].style.fontVariationSettings)[1];
      return { texto: lis.every((l, i) => l.querySelector('.txt').textContent === fs[i].palavras.map(w => w.texto).join(' ')), forte: peso(3, 1), fraca: peso(1, 0) }; });
    ver('corrigir: a frase tem a forma da voz, sem mudar o texto', fo.texto && fo.forte > fo.fraca + 200, JSON.stringify(fo));
    await p.ev(() => document.querySelectorAll('.frase')[1].click()); await dormir(80);
    ver('corrigir: a frase aberta fica em letra simples', await p.ev(() => document.querySelectorAll('.frase.sel .pal').length === 5 && !document.querySelector('.frase.sel .com-forma')));
    await p.ev(() => document.querySelectorAll('.frase')[0].click()); await dormir(80);
    ver('corrigir: ao fechar, a frase volta à forma da voz', await p.ev(() => document.querySelectorAll('.frase')[1].querySelectorAll('.com-forma').length) === 5);
    await p.ev(() => { const a = window.__app, t = document.getElementById('tempo'); a.irPara(2, true); t.value = 8.3; t.dispatchEvent(new Event('input', { bubbles: true })); }); await dormir(60);
    ver('parado, um salto no tempo não deixa a frase anterior no palco', await p.ev(() => document.querySelectorAll('#palco .block').length === 1 && !/ESTIVESTE/.test(document.getElementById('palco').textContent)));
    await p.ev(() => window.__app.irPara(8.6, true)); await dormir(80);
    const l = await p.ev(() => ({ txt: document.getElementById('leitura-palavra').textContent, tudo: document.getElementById('leitura-causas').textContent }));
    ver('porquê: a palavra que se ouve, com causa e efeito', l.txt === 'MANHÃ!' && /Força.*mais pesada/.test(l.tudo) && /raiva.*cantos/.test(l.tudo), l.tudo);
    const antes = l.tudo; await p.ev(() => { const a = window.__app; a.preverAjustes({ cena: { emocao: 0 } }); }); await dormir(50);
    const semEmo = await p.ev(() => document.getElementById('leitura-causas').textContent);
    ver('porquê: sem emoção nos ajustes, a emoção deixa de mexer na forma', semEmo !== antes && /raiva\s*sem diferença à vista/.test(semEmo)); await p.ev(() => window.__app.preverAjustes(window.__app.dialogo.ajustes));
    // cada palavra da cena: o que o painel diz é comparado com a mesma palavra composta a sério com essa causa a zero nos ajustes
    const v = await p.ev(async () => {
      const a = window.__app, { descrever, rodape } = await import('/js/leitura.js'), ps = a.dialogo.frases.flatMap(f => f.palavras.map(w => w.inicio + 0.02)), aj = a.dialogo.ajustes;
      const ler = x => { a.preverAjustes(x); return ps.map(t => { a.irPara(t, true); const l = a.motor.leitura(t), o = a.motor.palco.letters.filter(o => o.w.text === l.texto), hs = o.map(o => o.fs), m = [...o].sort((p, q) => p.ax0.wdth - q.ax0.wdth)[0]; return { l, d: descrever(l), pe: rodape(l).join(' '), wdth: m.ax0.wdth, wght: m.ax0.wght, fs: hs[0] }; }); };
      const T0 = performance.now(), n = ler(aj), ms = (performance.now() - T0) / ps.length, z = { ritmo: ler({ ...aj, cena: { ...(aj?.cena || {}), ritmo: 0 } }), emocao: ler({ ...aj, cena: { ...(aj?.cena || {}), emocao: 0 } }), forca: ler({ ...aj, cena: { ...(aj?.cena || {}), intensidade: 0 } }) }, maus = []; let ditos = 0;
      n.forEach((x, i) => { for (const [k, linha] of [['ritmo', 1], ['emocao', 2]]) for (const [txt, e, s] of [['mais larga', 'wdth', 1], ['mais estreita', 'wdth', -1], ['mais pesada', 'wght', 1], ['mais leve', 'wght', -1]]) if (x.d[linha].faz.includes(txt)) { ditos++; if (!((x[e] - z[k][i][e]) * s > 0)) maus.push(`${x.l.texto} ${k} ${txt}: ${z[k][i][e].toFixed(0)}→${x[e].toFixed(0)}`); }
        if (x.l.estreitada >= 5 !== /estreitada para caber/.test(x.pe)) maus.push(x.l.texto + ' estreitada'); });
      z.forca.forEach(x => { if (/maior|pequena|pesada|leve/.test(x.d[0].faz)) maus.push(`${x.l.texto}: ${x.d[0].faz}, com a intensidade a zero`); });
      a.preverAjustes(aj); a.irPara(8.6, true); return { ditos, maus, ms: +ms.toFixed(1), n: ps.length, perdoo: n.at(-1).pe + ' | ' + n.at(-1).d.map(x => x.faz).join(' / '), maior: n.filter(x => /maior/.test(x.d[0].faz)).length, apertadas: n.filter(x => x.l.estreitada >= 5).map(x => x.l.texto) };
    });
    ver('porquê: em todas as palavras, o que diz é o que a letra faz', v.ditos > 15 && v.maior > 2 && !v.maus.length, JSON.stringify(v));
    await p.tecla('p'); ver('P esconde o porquê', await p.ev(() => document.getElementById('leitura').hidden)); await p.tecla('p');
    await p.tecla('l'); ver('L mostra a legenda normal e esconde a letra', await p.ev(() => !document.getElementById('palco-legenda').hidden && getComputedStyle(document.getElementById('palco')).visibility === 'hidden')); await p.tecla('l');
    ver('L outra vez volta à letra', await p.ev(() => document.getElementById('palco-legenda').hidden && getComputedStyle(document.getElementById('palco')).visibility === 'visible'));
    await p.ev(() => { document.getElementById('seguir').focus(); document.getElementById('seguir').click(); }); await p.ate(() => window.__app.passo === 'ajustar'); await dormir(100);
    ver('ao mudar de ecrã, o foco vai para o título', await p.ev(() => document.activeElement.textContent) === 'Ajustar a expressividade');
    for (const [w, h] of [[1440, 900], [1280, 720], [1024, 768], [390, 844]]) for (const s of ['corrigir', 'ajustar', 'exportar']) {
      await p.tamanho(w, h); await passo(p, s);
      const m = await p.ev(() => { const c = document.querySelector('.camara'), t = document.querySelector('.transporte'); document.getElementById('mostrar-video').disabled = false; const bs = [...t.children].filter(x => x.offsetWidth).map(x => x.getBoundingClientRect()); const colados = bs.some((a, i) => bs.some((b, j) => j > i && a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1)); return { colados, lado: document.documentElement.scrollWidth - innerWidth, transporte: t.scrollWidth - t.clientWidth, camara: innerWidth > 900 ? c.scrollHeight - c.clientHeight : 0, tempo: document.getElementById('tempo').clientWidth }; });
      ver(`${w}×${h} ${s}: nada sai do ecrã`, !m.colados && m.lado <= 0 && m.transporte <= 0 && m.camara <= 1 && m.tempo >= 90, JSON.stringify(m));
    }
    ver('sem erros na página', !p.erros.length, p.erros.join(' | ')); await p.fechar();
  },
  async estreito() {
    const p = await abrirApp({ w: 390, h: 844 }); await exemplo(p);
    for (const [w, h] of [[390, 844], [360, 640], [430, 932], [600, 900], [820, 1100], [844, 390]]) for (const s of ['corrigir', 'ajustar']) {
      await p.tamanho(w, h); await passo(p, s);
      const m = await p.ev(async () => {
        const a = window.__app, $ = i => document.getElementById(i), maus = new Set(), cx = x => x.getBoundingClientRect(); scrollTo(0, 0); await new Promise(f => setTimeout(f, 60));
        const t = cx($('tocar')), e = cx($('ecra-inteiro')); if (Math.abs(t.top - e.top) > 4) maus.add('comandos em duas linhas');
        if (document.documentElement.scrollWidth > innerWidth) maus.add('a página anda para o lado');
        for (const f of a.dialogo.frases) for (const x of f.palavras) {
          a.irPara(x.inicio + 0.02, true); const l = $('leitura'), r = cx(l), q = cx($('palco-caixa'));
          if (!l.checkVisibility() || r.height < 60) maus.add('não se vê'); if (r.left < 0 || r.right > innerWidth + 1) maus.add('sai do ecrã');
          if (r.left < q.right - 1 && q.left < r.right - 1 && r.top < q.bottom - 1 && q.top < r.bottom - 1) maus.add('por cima do palco');
          if ($('leitura-palavra').textContent.toLowerCase() !== x.texto.toLowerCase()) maus.add('palavra errada: ' + x.texto);
          if (cx($('leitura-palavra')).right > cx($('leitura-palavra').parentNode).right + 1) maus.add('palavra cortada: ' + x.texto);
          for (const s of l.querySelectorAll('dt')) if (s.scrollWidth > s.clientWidth + 1) maus.add('medida cortada: ' + s.textContent);
          for (const dd of l.querySelectorAll('dd')) if (dd.scrollHeight > dd.clientHeight + 1) maus.add('texto cortado: ' + dd.textContent);
        }
        return { maus: [...maus], painel: Math.round(cx($('leitura')).height), camara: Math.round(cx(document.querySelector('.camara')).height) };
      });
      ver(`${w}×${h} ${s}: o porquê cabe e lê-se em todas as palavras`, !m.maus.length, JSON.stringify(m));
    }
    await p.tamanho(390, 844); await passo(p, 'corrigir'); const alto = () => p.ev(() => document.getElementById('palco-caixa').clientHeight), a1 = await alto(); await p.ev(() => document.getElementById('ver-leitura').click()); await dormir(100);
    ver('no telemóvel, o botão esconde o porquê e o palco volta a crescer', await p.ev(() => document.getElementById('leitura').hidden) && await alto() > a1);
    ver('sem erros na página', !p.erros.length, p.erros.join(' | ')); await p.fechar();
  },
  async exportar() {
    const p = await abrirApp(); await exemplo(p); await passo(p, 'exportar');
    const png = await exportar(p, 'png', { ate: '6' });
    ver('depois de exportar, o foco volta ao botão', await p.ev(() => document.activeElement.id) === 'exp-ir');
    const f = await p.ev(CONFERIR); ver('as imagens exportadas são a cena nesses instantes', f.n === 150 && f.diferentes > 100 && !f.maus.length, JSON.stringify(f));
    const [mov, mp4] = [await exportar(p, 'mov', { ate: '6' }), await exportar(p, 'mp4', { ate: '6' })];
    ver('.zip de imagens', png.h?.startsWith('PK'), JSON.stringify(png)); ver('.mov ProRes', /ftyp/.test(mov.h || ''), JSON.stringify(mov)); ver('.mp4 a seguir a duas exportações', mp4.vid?.[2] === 6, JSON.stringify(mp4));
    const q = await p.ev(CONFERIR_MP4); ver('o .mp4 mostra as mesmas imagens, no mesmo instante', q.every(x => x.igual < 4 && x.igual < x.outra), JSON.stringify(q));
    ver('sem erros na página', !p.erros.length, p.erros.join(' | ')); await p.fechar();
  },
  async comparar() {
    const p = await abrirApp(); await exemplo(p); const wh = await porVideo(p); ver('o vídeo de teste abre', wh && wh[0] === 320, String(wh)); await passo(p, 'exportar');
    const r = await exportar(p, 'lado', { ate: '2' }); ver('lado a lado: um .mp4 com o dobro da largura', r.vid?.[0] === 1440 && r.vid?.[1] === 900, JSON.stringify(r));
    const c = await p.ev(async () => { const v = document.createElement('video'); v.muted = true; v.src = URL.createObjectURL(window.__ultimoFicheiro); await new Promise(f => { v.onloadeddata = f; }); v.currentTime = 1.8; await new Promise(f => { v.onseeked = f; }); const k = Object.assign(document.createElement('canvas'), { width: 1440, height: 900 }), x = k.getContext('2d'); x.drawImage(v, 0, 0); window.__k = k;
      const claros = (a, y) => { const d = x.getImageData(a, y, 720, 120).data; let n = 0; for (let i = 0; i < d.length; i += 4) if (d[i] > 225 && d[i + 1] > 225 && d[i + 2] > 225) n++; return n; }; const f = a => [...x.getImageData(a, 500, 1, 1).data].slice(0, 3); return { esq: claros(0, 760), dir: claros(720, 760), a: f(300), b: f(1020), img: k.toDataURL('image/png') }; });
    ver('a legenda está só na metade esquerda', c.esq > 300 && c.dir < c.esq / 10, `${c.esq} / ${c.dir}`); ver('as duas metades têm a mesma imagem por trás', c.a.every((v, i) => Math.abs(v - c.b[i]) < 6), `${c.a} / ${c.b}`);
    if (process.env.FOTOS) (await import('node:fs')).writeFileSync(process.env.FOTOS + '/lado.png', Buffer.from(c.img.split(',')[1], 'base64'));
    ver('sem erros na página', !p.erros.length, p.erros.join(' | ')); await p.fechar();
  },
  async cartaz() {
    const p = await abrirApp(); await exemplo(p); await passo(p, 'exportar');
    await p.ev(() => document.querySelector('input[value=cartaz]').click()); await p.ate(() => !document.getElementById('palco-cartaz').hidden);
    ver('a pré-visualização é o cartaz em pequeno', await p.ev(() => document.getElementById('palco-cartaz').width) === 1100);
    const c = await p.ev(async () => {
      const { desenharCartaz } = await import('/js/exportar/cartaz.js'), { fontesEmbutidas } = await import('/js/exportar/fotogramas.js'), d = window.__app.dialogo, op = { fontes: await fontesEmbutidas(window.__app.fontes), largura: 1400, titulo: 'x', fundo: 'transparente' }, cv = await desenharCartaz(d, op), x = cv.getContext('2d');
      const tinta = cv.falas.map(f => { const q = x.getImageData(f.x, f.y, Math.max(1, f.w), Math.max(1, f.h)).data; let n = 0; for (let i = 3; i < q.length; i += 4) if (q[i] > 128) n++; return n / (q.length / 4); });
      const m = structuredClone(d), pal = m.frases[3].palavras[1]; pal.momento = true; pal.momento_tipo = 'forte'; const cm = await desenharCartaz(m, op);
      return { ids: cv.falas.map(f => f.id).join() === d.frases.map(f => f.id).join(), n: cv.falas.length, tinta: tinta.map(t => +t.toFixed(2)), comMomento: cm.falas.length };
    });
    ver('o cartaz tem as 8 falas, todas com tinta', c.ids && c.n === 8 && c.tinta.every(t => t > 0.08), JSON.stringify(c));
    ver('com o cartaz à frente, a cena não toca às escondidas', await p.ev(() => { window.__app.tocar(true); return !window.__app.aTocar; }));
    const pdf = await exportar(p, 'cartaz'); ver('.pdf', pdf.h?.startsWith('%PDF-1.4'), JSON.stringify(pdf));
    if (process.env.FOTOS) (await import('node:fs')).writeFileSync(process.env.FOTOS + '/cartaz.pdf', Buffer.from(await p.ev(async () => { const u = new Uint8Array(await window.__ultimoFicheiro.arrayBuffer()); let s = ''; for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode(...u.subarray(i, i + 32768)); return btoa(s); }), 'base64'));
    // cena comprida: a de exemplo repetida oito vezes
    const g = await p.ev(async () => { const { desenharCartaz } = await import('/js/exportar/cartaz.js'), { fontesEmbutidas } = await import('/js/exportar/fotogramas.js'); const d = structuredClone(window.__app.dialogo), b = d.frases; d.frases = Array.from({ length: 8 }, (_, k) => structuredClone(b).map(f => { f.id += '_' + k; f.inicio += 24 * k; f.fim += 24 * k; f.palavras.forEach(w => { w.inicio += 24 * k; w.fim += 24 * k; }); return f; })).flat(); d.origem.duracao = 192;
      const t = performance.now(), c = await desenharCartaz(d, { fontes: await fontesEmbutidas(window.__app.fontes), largura: 1400, titulo: 'Cena comprida', fundo: 'escuro' }); return { ms: Math.round(performance.now() - t), img: c.toDataURL('image/png') }; });
    ver('uma cena com 64 falas cabe na folha', g.img.length > 1e5, g.ms + ' ms'); if (process.env.FOTOS) (await import('node:fs')).writeFileSync(process.env.FOTOS + '/comprida.png', Buffer.from(g.img.split(',')[1], 'base64'));
    ver('sem erros na página', !p.erros.length, p.erros.join(' | ')); await p.fechar();
  },
  async fontes() {
    const p = await abrirApp(); await exemplo(p); await passo(p, 'ajustar');
    const usadas = () => p.ev(() => { const a = window.__app; return Object.fromEntries(['A', 'B'].map(v => { const i = a.motor.frases.findIndex(f => f.v === v); a.tocar(false); a.irPara(a.motor.frases[i].end, true); return [v, [...new Set(a.motor.palco.letters.map(o => o.ax.fonte))].join()]; })); });
    const antes = await usadas();
    ver('a lista tem a automática e dez fontes', await p.ev(() => document.querySelectorAll('.fonte').length) === 11);
    ver('as derivadas ainda não se descarregaram', await p.ev(() => !performance.getEntriesByType('resource').some(r => /fontes\/Dito(Maquina|Mao)\.woff2/.test(r.name))));
    // a voz A à mão, a B à máquina; a emoção e a força continuam a mexer nos eixos
    const escolher = (voz, k) => p.ev(async (voz, k) => { const a = window.__app; a.sel = a.dialogo.frases.find(f => f.voz === voz).id; a.avisar('sel', a.sel); document.querySelector('[data-ambito=voz]').click(); document.getElementById('fonte-' + k).click(); }, voz, k);
    await escolher('A', 'mao'); await escolher('B', 'maquina');
    await p.ate(() => ['Dito Mão', 'Dito Máquina'].every(f => [...document.fonts].some(x => x.family.replace(/"/g, '') === f && x.status === 'loaded'))); await dormir(300);
    const depois = await usadas(); ver('cada voz fica com a sua', depois.A === 'mao' && depois.B === 'maquina', JSON.stringify([antes, depois]));
    const eixos = await p.ev(() => { const s = new Set(); const a = window.__app; a.motor.frases.forEach((f, i) => { a.motor.reiniciar(); a.motor.render(f.end); a.motor.palco.letters.forEach(o => s.add(o.el.style.fontVariationSettings)); }); return { n: s.size, mau: [...s].filter(x => /NaN|undefined|XOPQ/.test(x) || !/YTUC/.test(x)) }; });
    ver('a voz continua a mexer nos eixos', eixos.n > 20 && !eixos.mau.length, JSON.stringify(eixos));
    const at = () => p.ev(() => { const a = window.__app, i = a.motor.frases.findIndex(q => q.words.some(w => /^nata/i.test(w.text))); a.motor.reiniciar(); a.motor.render(a.motor.frases[i].end); const ls = a.motor.palco.letters.filter(o => /^nata/i.test(o.w.text)); return ls.slice(0, 2).map(o => parseFloat(o.el.style.marginRight)); });
    const maquina = await at(); await escolher('B', 'contraste'); await p.ate(() => [...document.fonts].some(x => x.family.replace(/"/g, '') === 'Dito Contraste' && x.status === 'loaded')); await dormir(400); const contraste = await at(); await p.ev(() => document.getElementById('desfazer').click()); await dormir(300);
    ver('o par AT junta-se na Contraste; na Máquina, de largura fixa, não', contraste[1] < contraste[0] - 0.02 && Math.abs(maquina[1] - maquina[0]) < 0.002, JSON.stringify({ contraste, maquina }));
    const fora = await p.ev(() => { const a = window.__app, r = []; a.motor.frases.forEach((f, i) => { const b = a.motor.parada(i), s = a.motor.palco.el; if (b.x0 < -1 || b.y0 < -1 || b.x1 > s.clientWidth + 1 || b.y1 > s.clientHeight + 1) r.push([i, b.x0, b.y0, b.x1, b.y1]); }); a.irPara(a.t, true); return r; });
    ver('nenhuma frase sai do palco', !fora.length, JSON.stringify(fora));
    if (process.env.FOTOS) for (const v of ['A', 'B']) { await p.ev(v => { const a = window.__app; a.tocar(false); a.repetir = null; const f = a.dialogo.frases.filter(x => x.voz === v)[1]; a.sel = f.id; a.avisar('sel', f.id); a.tocar(false); a.irPara(f.fim, true); }, v); await dormir(200); await p.foto(`${process.env.FOTOS}/fontes-${v}.png`); }
    await passo(p, 'corrigir'); await dormir(600); ver('a transcrição escreve-se com a fonte da voz', await p.ev(() => /Dito M(ão|áquina)/.test([...document.querySelectorAll('.pal')].map(x => x.style.fontFamily).join())));
    if (process.env.FOTOS) await p.foto(process.env.FOTOS + '/fontes-texto.png');
    ver('desfazer volta atrás', await p.ev(() => { document.getElementById('desfazer').click(); document.getElementById('desfazer').click(); return !JSON.stringify(window.__app.dialogo.ajustes || {}).includes('fonte'); }));
    await p.ev(() => { document.getElementById('refazer').click(); document.getElementById('refazer').click(); });
    await passo(p, 'exportar');
    const c = await p.ev(async () => {
      const { desenharCartaz, cartazEmContornos } = await import('/js/exportar/cartaz.js'), { svg } = await import('/js/exportar/contornos.js'), { fontesEmbutidas } = await import('/js/exportar/fotogramas.js'), { fontesDaCena } = await import('/js/fontes.js');
      const a = window.__app, d = a.dialogo, op = { fontes: await fontesEmbutidas(a.fontes, fontesDaCena(d)), urls: a.fontes, largura: 1754, titulo: 'x', fundo: 'transparente' }, cv = await desenharCartaz(d, op), txt = svg(await cartazEmContornos(d, op));
      const img = new Image(); img.src = URL.createObjectURL(new Blob([txt], { type: 'image/svg+xml' })); await img.decode(); const k = Object.assign(document.createElement('canvas'), { width: cv.width, height: cv.height }), x = k.getContext('2d'); x.drawImage(img, 0, 0);
      const falas = cv.falas.map(f => { const q = [f.x - 9, f.y - 9, f.w + 18, f.h + 18].map(Math.round), u = cv.getContext('2d').getImageData(...q).data, v = x.getImageData(...q).data; let n = 0, t = 0; const L = q[2] * 4, perto = (z, i) => { for (let j = -3; j <= 3; j++) if (z[i + j * L + 3] > 100) return true; return false; };
        for (let i = 0; i < u.length; i += 4) { if (u[i + 3] > 200) { t++; if (!perto(v, i)) n++; } else if (v[i + 3] > 200 && !perto(u, i)) n++; } return +(n / t).toFixed(4); });
      return { falas, a: cv.toDataURL() };
    });
    ver('o cartaz em imagem e em contornos são iguais com as fontes escolhidas', c.falas.every(x => x < 0.012), c.falas.join(' '));
    if (process.env.FOTOS) (await import('node:fs')).writeFileSync(process.env.FOTOS + '/fontes-cartaz.png', Buffer.from(c.a.split(',')[1], 'base64'));
    ver('sem erros na página', !p.erros.length, p.erros.join(' | ')); await p.fechar();
  },
  async vetores() {
    const p = await abrirApp(); await exemplo(p); await passo(p, 'exportar');
    // o cartaz em contornos e o cartaz em imagem têm de ser a mesma folha, com palavras em destaque e tudo.
    // Na altura aceitam-se 3 px (1 px do palco): o browser arredonda a linha de base de cada letra ao píxel, os contornos não.
    const c = await p.ev(async () => {
      const { desenharCartaz, cartazEmContornos } = await import('/js/exportar/cartaz.js'), { svg } = await import('/js/exportar/contornos.js'), { fontesEmbutidas } = await import('/js/exportar/fotogramas.js');
      const a = window.__app, d = structuredClone(a.dialogo), w = d.frases[3].palavras[1]; w.momento = true; w.momento_tipo = 'forte';
      const op = { fontes: await fontesEmbutidas(a.fontes), urls: a.fontes, largura: 1754, titulo: 'Avó, já são três', fundo: 'transparente' }, cv = await desenharCartaz(d, op), t = performance.now(), des = await cartazEmContornos(d, op), ms = Math.round(performance.now() - t), txt = svg(des);
      const img = new Image(); img.src = URL.createObjectURL(new Blob([txt], { type: 'image/svg+xml' })); await img.decode(); const k = Object.assign(document.createElement('canvas'), { width: cv.width, height: cv.height }), x = k.getContext('2d'); x.drawImage(img, 0, 0);
      const falas = cv.falas.map(f => { const q = [f.x - 9, f.y - 9, f.w + 18, f.h + 18].map(Math.round), u = cv.getContext('2d').getImageData(...q).data, v = x.getImageData(...q).data; let n = 0, tinta = 0, cor = 0; const L = q[2] * 4, perto = (z, i) => { for (let j = -3; j <= 3; j++) if (z[i + j * L + 3] > 100) return true; return false; }; for (let i = 0; i < u.length; i += 4) { if ((u[i + 3] > 200 && !perto(v, i)) || (v[i + 3] > 200 && !perto(u, i))) n++; if (u[i + 3] > 250 && v[i + 3] > 250) { tinta++; if (Math.abs(u[i] - v[i]) + Math.abs(u[i + 1] - v[i + 1]) + Math.abs(u[i + 2] - v[i + 2]) > 9) cor++; } } return { dif: +(n / tinta).toFixed(4), cor, tinta }; });
      return { ms, falas, kb: Math.round(txt.length / 1024), semFonte: !/<text|<image|font/.test(txt), a: cv.toDataURL(), b: k.toDataURL() };
    });
    ver('cada fala em contornos é igual à da imagem, na forma e na cor', c.falas.length === 8 + 2 && c.falas.every(f => f.tinta > 500 && f.dif < 0.01 && f.cor < f.tinta * 0.01) && c.semFonte, JSON.stringify({ falas: c.falas, ms: c.ms, kb: c.kb }));
    const z = await exportar(p, 'svg', { tam: '1080' }); ver('.zip de vetores', z.h?.startsWith('PK'), JSON.stringify(z));
    const f = await p.ev(async () => {
      const b = await window.__ultimoFicheiro.arrayBuffer(), v = new DataView(b), r = []; let o = 0; while (o + 30 < b.byteLength && v.getUint32(o, true) === 0x04034b50) { const n = v.getUint32(o + 18, true), l = v.getUint16(o + 26, true); r.push([new TextDecoder().decode(new Uint8Array(b, o + 30, l)), new TextDecoder().decode(new Uint8Array(b, o + 30 + l, n))]); o += 30 + l + n; }
      const maus = r.filter(([n]) => n.endsWith('.svg')).filter(([, t]) => { const x = new DOMParser().parseFromString(t, 'image/svg+xml'), e = x.documentElement; if (x.querySelector('parsererror') || e.getAttribute('viewBox') !== '0 0 1080 1350') return true; const s = document.body.appendChild(document.importNode(e, true)), q = s.getBBox(); s.remove(); return !(q.x > -20 && q.y > -20 && q.x + q.width < 1100 && q.y + q.height < 1370 && q.width > 100); });
      return { nomes: r.map(x => x[0]), maus: maus.map(x => x[0]), tudo: r };
    });
    ver('um .svg por frase, válido e dentro do palco', f.nomes.length === 9 && !f.maus.length, JSON.stringify([f.nomes, f.maus]));
    await p.ev(() => document.querySelector('input[value=cartaz]').click());
    for (const [tipo, cab] of [['svg', '<svg xml'], ['pdf', '%PDF-1.4']]) { await p.ev(t => { const e = document.getElementById('cartaz-tipo'); e.value = t; e.dispatchEvent(new Event('change')); document.getElementById('cartaz-fundo').value = 'transparente'; }, tipo); const r = await exportar(p, 'cartaz'); ver(`cartaz .${tipo}, também sem fundo`, r.h === cab, JSON.stringify(r)); }
    if (process.env.FOTOS) { const fs = await import('node:fs'), g = (n, b) => fs.writeFileSync(process.env.FOTOS + '/' + n, b); g('cartaz-imagem.png', Buffer.from(c.a.split(',')[1], 'base64')); g('cartaz-contornos.png', Buffer.from(c.b.split(',')[1], 'base64')); for (const [n, t] of f.tudo) g(n, t); g('vetores.pdf', Buffer.from(await p.ev(async () => { const u = new Uint8Array(await window.__ultimoFicheiro.arrayBuffer()); let s = ''; for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode(...u.subarray(i, i + 32768)); return btoa(s); }), 'base64')); }
    ver('sem erros na página', !p.erros.length, p.erros.join(' | ')); await p.fechar();
  },
};
const qual = process.argv[2];
if (qual) { if (!PARTES[qual]) { console.log('Partes: ' + Object.keys(PARTES).join(', ')); process.exit(2); } const corta = setTimeout(() => { console.log('FALHA passou 90 s'); process.exit(1); }, 90000); await PARTES[qual](); clearTimeout(corta); process.exit(falhas.length ? 1 : 0); }
const r = await Promise.all(Object.keys(PARTES).map(n => new Promise(f => { let s = ''; const c = spawn(process.execPath, [fileURLToPath(import.meta.url), n]); c.stdout.on('data', d => { s += d; }); c.stderr.on('data', d => { s += d; }); c.on('exit', k => { console.log(`\n== ${n}\n${s.trimEnd()}`); f(k); }); })));
process.exit(r.some(Boolean) ? 1 : 0);
