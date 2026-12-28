// Mudar a frequência de amostragem (ex.: 44,1 kHz → 16 kHz) com sinc janelada (Kaiser), sem aliasing.
function i0(x) { let s = 1, t = 1; for (let k = 1; k < 30; k++) { t *= (x / (2 * k)) ** 2; s += t; } return s; }

export function reamostrar(x, de, para, meiaLargura = 32, beta = 8.6) {
  if (de === para) return Float32Array.from(x);
  const r = para / de, n = Math.floor(x.length * r), y = new Float32Array(n);
  const corte = Math.min(1, r) * 0.97;            // passa-baixo um pouco abaixo de metade da nova frequência
  const meia = Math.ceil(meiaLargura / Math.min(1, r)), ib = i0(beta);
  // tabela da janela·sinc em 512 sub-passos por amostra de origem
  const SUB = 512, tab = new Float32Array((meia + 1) * SUB + 1);
  for (let i = 0; i < tab.length; i++) {
    const d = i / SUB, u = d / (meia + 1);
    const w = u >= 1 ? 0 : i0(beta * Math.sqrt(1 - u * u)) / ib;
    tab[i] = w * corte * (d === 0 ? 1 : Math.sin(Math.PI * corte * d) / (Math.PI * corte * d));
  }
  for (let j = 0; j < n; j++) {
    const t = j / r, c = Math.floor(t);
    let s = 0;
    for (let k = c - meia; k <= c + meia + 1; k++) {
      if (k < 0 || k >= x.length) continue;
      const d = Math.abs(t - k) * SUB, i = d | 0;
      if (i + 1 >= tab.length) continue;
      s += x[k] * (tab[i] + (tab[i + 1] - tab[i]) * (d - i));
    }
    y[j] = s;
  }
  return y;
}

export const paraMono = (l, r) => { const m = new Float32Array(l.length); for (let i = 0; i < l.length; i++) m[i] = (l[i] + r[i]) / 2; return m; };
