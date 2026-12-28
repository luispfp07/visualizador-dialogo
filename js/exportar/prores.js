// Codificador ProRes 4444 com canal alfa (SMPTE RDD 36), em JavaScript: os browsers não trazem nenhum, e é o formato
// que o After Effects, o Premiere, o Final Cut e o DaVinci abrem com transparência sem mais nada.
// Entra um RGBA de 8 bits (alfa direto, como o getImageData), sai um fotograma "icpf". Cada fotograma é independente.
// Cor: Y'CbCr BT.709, 10 bits, gama de vídeo. Alfa: 8 bits, sem perdas.

const VARRER = [0, 1, 8, 9, 2, 3, 10, 11, 16, 17, 24, 25, 18, 19, 26, 27, 4, 5, 12, 20, 13, 6, 7, 14, 21, 28, 29, 22, 15, 23, 30, 31, 32, 33, 40, 48, 41, 34, 35, 42, 49, 56, 57, 50, 43, 36, 37, 44, 51, 58, 59, 52, 45, 38, 39, 46, 53, 60, 61, 54, 47, 55, 62, 63];
const DC_LIVRO = [0x04, 0x28, 0x4D, 0x70], AC_LIVRO = [0x04, 0x28, 0x4C, 0x05, 0x29, 0x06, 0x0A];
const LIVRO_CORRIDA = [5, 5, 3, 3, 0, 4, 4, 4, 4, 1, 1, 1, 1, 1, 1, 2].map(i => AC_LIVRO[i]), LIVRO_NIVEL = [0, 6, 3, 5, 0, 1, 1, 1, 1, 2].map(i => AC_LIVRO[i]);
const MATRIZ = 4; // matriz de quantização lisa: o lettering é feito de contornos, todas as frequências contam
const COS = new Float64Array(64);
for (let u = 0; u < 8; u++) for (let x = 0; x < 8; x++) COS[u * 8 + x] = (u ? 0.5 : Math.SQRT1_2 / 2) * Math.cos((2 * x + 1) * u * Math.PI / 16);

class Bits {
  constructor(n) { this.b = new Uint8Array(n); this.p = 0; this.acc = 0; this.n = 0; }
  garantir(x) { if (this.p + x > this.b.length) { const c = new Uint8Array(Math.max(this.b.length * 2, this.p + x)); c.set(this.b.subarray(0, this.p)); this.b = c; } }
  por(n, v) { while (n > 8) { n -= 8; this.por8(8, (v >>> n) & 255); } if (n) this.por8(n, v & ((1 << n) - 1)); }
  por8(n, v) { this.acc = (this.acc << n) | v; this.n += n; if (this.n >= 8) { this.n -= 8; this.b[this.p++] = (this.acc >>> this.n) & 255; this.acc &= (1 << this.n) - 1; } }
  fechar() { if (this.n) { this.b[this.p++] = (this.acc << (8 - this.n)) & 255; this.n = 0; this.acc = 0; } }
}
// códigos Golomb-Rice / exp-Golomb combinados
function vlc(o, livro, val) {
  const troca = (livro & 3) + 1, rice = livro >> 5, exp = (livro >> 2) & 7, lim = troca << rice;
  if (val >= lim) { val -= lim - (1 << exp); const e = 31 - Math.clz32(val); o.por(e - exp + troca, 0); o.por(e + 1, val); }
  else { const q = val >> rice; if (q) o.por(q, 0); o.por8(1, 1); if (rice) o.por(rice, val & ((1 << rice) - 1)); }
}
const zz = x => (x << 1) ^ (x >> 31);

export function criarProRes(W, H, q = 3) {
  const mbW = (W + 15) >> 4, mbH = (H + 15) >> 4, PASSO = 4 / (MATRIZ * q);
  const larguras = []; for (let x = 0; x < mbW;) { let n = 8; while (mbW - x < n) n >>= 1; larguras.push([x, n]); x += n; }
  const nFatias = larguras.length * mbH;
  const px = new Float32Array(3 * 256 * 8), al = new Uint8Array(256 * 8), coef = new Int32Array(64 * 32), tmp = new Float64Array(64);
  const o = new Bits(W * H);

  // um bloco 8×8 (x, y dentro da fatia) → coeficientes quantizados
  function bloco(pl, larg, x, y, destino) {
    const base = pl * 2048 + y * larg + x, dc0 = px[base]; let liso = true;
    for (let j = 0; j < 8 && liso; j++) for (let i = 0; i < 8; i++) if (px[base + j * larg + i] !== dc0) { liso = false; break; }
    if (liso) { coef.fill(0, destino, destino + 64); coef[destino] = Math.round((dc0 - 512) * 8 * PASSO); return; }
    for (let j = 0; j < 8; j++) { const l = base + j * larg; for (let u = 0; u < 8; u++) { let s = 0; const c = u * 8; for (let i = 0; i < 8; i++) s += (px[l + i] - 512) * COS[c + i]; tmp[j * 8 + u] = s; } }
    for (let u = 0; u < 8; u++) for (let v = 0; v < 8; v++) { let s = 0; const c = v * 8; for (let j = 0; j < 8; j++) s += tmp[j * 8 + u] * COS[c + j]; coef[destino + v * 8 + u] = Math.round(s * PASSO); }
  }
  function plano(pl, nMb) {
    const larg = nMb * 16, nB = nMb * 4;
    for (let m = 0; m < nMb; m++) { // luma: linha a linha; croma: coluna a coluna
      const x = m * 16, d = m * 256, [a, b] = pl ? [128, 64] : [64, 128];
      bloco(pl, larg, x, 0, d); bloco(pl, larg, x + 8, 0, d + a); bloco(pl, larg, x, 8, d + b); bloco(pl, larg, x + 8, 8, d + 192);
    }
    let ant = coef[0], sinal = 0, livro = 3; vlc(o, 0xB8, zz(ant));
    for (let b = 1; b < nB; b++) {
      const dc = coef[b * 64], dif = dc - ant, novo = dif >> 31, cod = zz((dif ^ sinal) - sinal);
      vlc(o, DC_LIVRO[livro], cod); livro = Math.min(3, (cod + (cod & 1)) >> 1); sinal = novo; ant = dc;
    }
    let lc = LIVRO_CORRIDA[4], ln = LIVRO_NIVEL[2], corrida = 0;
    for (let i = 1; i < 64; i++) for (let k = VARRER[i], b = 0; b < nB; b++, k += 64) {
      const v = coef[k]; if (!v) { corrida++; continue; }
      const a = Math.abs(v); vlc(o, lc, corrida); vlc(o, ln, a - 1); o.por8(1, v < 0 ? 1 : 0);
      lc = LIVRO_CORRIDA[Math.min(corrida, 15)]; ln = LIVRO_NIVEL[Math.min(a, 9)]; corrida = 0;
    }
    o.fechar();
  }
  function alfa(n) {
    let ant = 255, corrida = 0;
    const dif = c => { let d = (c - ant) & 255; if (d >= 248) d -= 256; if (d < -8 || d > 8 || !d) { o.por8(1, 1); o.por8(8, d & 255); } else { o.por8(1, 0); o.por8(3, Math.abs(d) - 1); o.por8(1, d < 0 ? 1 : 0); } ant = c; };
    const fecha = () => { if (!corrida) o.por8(1, 1); else { o.por8(1, 0); if (corrida < 16) o.por8(4, corrida); else o.por(15, corrida); } corrida = 0; };
    dif(al[0]); for (let i = 1; i < n; i++) { if (al[i] !== ant) { fecha(); dif(al[i]); } else corrida++; }
    fecha(); o.fechar();
  }
  // copia uma fatia da imagem; os píxeis transparentes ficam com a cor da letra vizinha, para o contorno não ganhar uma orla escura
  function lerFatia(rgba, mx, my, nMb) {
    const larg = nMb * 16; let temTinta = false;
    for (let y = 0; y < 16; y++) { const yy = Math.min(H - 1, my * 16 + y) * W; for (let x = 0; x < larg; x++) { const a = al[y * larg + x] = rgba[(yy + Math.min(W - 1, mx * 16 + x)) * 4 + 3]; if (a) temTinta = true; } }
    if (!temTinta) { px.fill(64, 0, larg * 16); px.fill(512, 2048, 2048 + larg * 16); px.fill(512, 4096, 4096 + larg * 16); return false; }
    let ur = 0, ug = 0, ub = 0;
    for (let by = 0; by < 16; by += 8) for (let bx = 0; bx < larg; bx += 8) {
      let r = 0, g = 0, b = 0, s = 0;
      for (let y = by; y < by + 8; y++) { const yy = Math.min(H - 1, my * 16 + y) * W; for (let x = bx; x < bx + 8; x++) { const a = al[y * larg + x]; if (a) { const k = (yy + Math.min(W - 1, mx * 16 + x)) * 4; r += rgba[k] * a; g += rgba[k + 1] * a; b += rgba[k + 2] * a; s += a; } } }
      if (s) { ur = r / s; ug = g / s; ub = b / s; }
      for (let y = by; y < by + 8; y++) { const yy = Math.min(H - 1, my * 16 + y) * W; for (let x = bx; x < bx + 8; x++) {
        const i = y * larg + x, k = (yy + Math.min(W - 1, mx * 16 + x)) * 4, v = al[i] > 0, R = v ? rgba[k] : ur, G = v ? rgba[k + 1] : ug, B = v ? rgba[k + 2] : ub, Y = 0.2126 * R + 0.7152 * G + 0.0722 * B;
        px[i] = 64 + Y * 876 / 255; px[2048 + i] = 512 + (B - Y) / 1.8556 * 896 / 255; px[4096 + i] = 512 + (R - Y) / 1.5748 * 896 / 255;
      } }
    }
    return true;
  }

  const VAZIAS = new Map(); // quase todo o fotograma é vazio: essas fatias são sempre iguais, codificam-se uma vez
  return function fotograma(rgba) {
    const CAB = 8 + 148 + 8, tab = CAB, dados = tab + nFatias * 2;
    o.p = dados; o.n = 0; o.acc = 0; let f = 0;
    for (let my = 0; my < mbH; my++) for (const [mx, nMb] of larguras) {
      o.garantir(1 << 17);
      const ini = o.p, tinta = lerFatia(rgba, mx, my, nMb), feita = !tinta && VAZIAS.get(nMb);
      if (feita) { o.b.set(feita, ini); o.p += feita.length; o.b[tab + f * 2] = feita.length >> 8; o.b[tab + f * 2 + 1] = feita.length & 255; f++; continue; }
      o.p += 8;
      const tam = [0, 1, 2].map(pl => { const a = o.p; plano(pl, nMb); return o.p - a; });
      alfa(nMb * 256);
      const b = o.b; b[ini] = 8 << 3; b[ini + 1] = q; tam.forEach((t, i) => { b[ini + 2 + i * 2] = t >> 8; b[ini + 3 + i * 2] = t & 255; });
      const total = o.p - ini; if (total > 65535) throw new Error('fatia ProRes grande demais'); b[tab + f * 2] = total >> 8; b[tab + f * 2 + 1] = total & 255; f++;
      if (!tinta) VAZIAS.set(nMb, b.slice(ini, o.p));
    }
    const b = o.b, V = new DataView(b.buffer);
    V.setUint32(0, o.p); b.set([105, 99, 112, 102], 4); // "icpf"
    V.setUint16(8, 148); V.setUint16(10, 1); b.set([97, 112, 108, 48], 12); V.setUint16(16, W); V.setUint16(18, H);
    b.set([0xC0, 0, 1, 1, 1, 1, 0, 3], 20); b.fill(MATRIZ, 28, 28 + 128); // 4:4:4 progressivo, BT.709, alfa de 8 bits, duas matrizes
    b[156] = 8 << 3; V.setUint32(157, o.p - 156); V.setUint16(161, nFatias); b[163] = 3 << 4;
    return b.slice(0, o.p);
  };
}
