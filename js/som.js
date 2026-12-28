// O som do vídeo, para a onda da linha do tempo e para o .mp4 exportado.
const LIMITE_ONDA = 700 * 1048576; // acima disto, ler o ficheiro todo para a memória só para a onda não compensa

export async function descodificar(ficheiro, escala) {
  const ctx = new OfflineAudioContext(2, 1, escala);
  try { return await ctx.decodeAudioData(await ficheiro.arrayBuffer()); } catch { return null; } // vídeo sem som, ou formato que o browser não lê
}
// Volume ao longo do tempo, 0 a 1, com uma amostra a cada `passo` segundos. null se não houver som.
export async function lerOnda(ficheiro, passo = 0.02) {
  if (ficheiro.size > LIMITE_ONDA || typeof OfflineAudioContext === 'undefined') return null;
  const b = await descodificar(ficheiro, 8000); if (!b) return null;
  const x = b.getChannelData(0), k = Math.round(b.sampleRate * passo), n = Math.ceil(x.length / k), v = new Float32Array(n); let max = 0;
  for (let i = 0; i < n; i++) { let s = 0; const z = Math.min(x.length, (i + 1) * k); for (let j = i * k; j < z; j++) s += x[j] * x[j]; v[i] = Math.sqrt(s / Math.max(1, z - i * k)); if (v[i] > max) max = v[i]; }
  if (max < 1e-4) return null;
  for (let i = 0; i < n; i++) v[i] = Math.pow(v[i] / max, 0.6); // a fala baixa também se vê
  return { passo, v };
}

// Onde acaba cada palavra, contado só em tempo com som. Reparte-se pelo tamanho das palavras,
// mas uma pausa a sério (0,15 s ou mais) puxa para si a fronteira mais próxima: "Eu, … saí" não se cola.
function fronteiras(pesos, ac, passo) {
  const n = pesos.length, T = ac.at(-1), pausas = []; let z = 0;
  for (let i = 1; i < ac.length; i++) { if (ac[i] === ac[i - 1]) z++; else { if (z * passo >= 0.15 && ac[i - 1] > 0) pausas.push([z, ac[i - 1]]); z = 0; } }
  let presas = [[0, 0], [n, T]]; // [palavra, posição]
  const calcular = () => { const B = [0]; for (let s = 0; s < presas.length - 1; s++) { const [i, x] = presas[s], [j, y] = presas[s + 1], tot = pesos.slice(i, j).reduce((a, b) => a + b, 0); let soma = 0; for (let k = i; k < j; k++) { soma += pesos[k]; B[k + 1] = x + (y - x) * soma / tot; } } return B; };
  for (const [, c] of pausas.sort((a, b) => b[0] - a[0])) {
    const B = calcular(), livre = j => !presas.some(p => p[0] === j) && presas.every(([i, x]) => (i < j) === (x < c));
    let m = -1; for (let j = 1; j < n; j++) if (livre(j) && (m < 0 || Math.abs(B[j] - c) < Math.abs(B[m] - c))) m = j;
    if (m > 0 && Math.abs(B[m] - c) < 0.8 * T / n) presas = [...presas, [m, c]].sort((a, b) => a[0] - b[0]);
  }
  return calcular();
}

// Força e tempo das palavras a partir do volume, para cenas que começaram em legendas. Devolve um diálogo novo, ou null se o som não chegar.
// Tempo: dentro da legenda, as palavras repartem-se só pelo tempo em que há som (o silêncio não conta).
// Força: o volume de cada palavra, em dB, comparado com a mediana da cena. Não separa a voz da música.
export function forcaPeloSom(d, { passo, v }) {
  const db = i => { const x = v[i]; return x > 0 ? 20 / 0.6 * Math.log10(x) : -90; }; // desfaz a curva de lerOnda
  const n = JSON.parse(JSON.stringify(d)), medidas = [];
  for (const f of n.frases) {
    const a = Math.floor(f.inicio / passo), b = Math.min(v.length, Math.ceil(f.fim / passo)); if (b - a < 3 || !f.palavras.length) continue;
    let pico = -90; for (let i = a; i < b; i++) pico = Math.max(pico, db(i));
    if (pico < -50) continue; // sem som nesta legenda
    const cheio = i => db(i) > pico - 25 ? 1 : 0, ac = [0]; for (let i = a; i < b; i++) ac.push(ac.at(-1) + cheio(i));
    const pesos = f.palavras.map(p => 2 + [...p.texto].length), B = fronteiras(pesos, ac, passo); let k = 0;
    const tempo = alvo => { while (k < ac.length - 1 && ac[k + 1] < alvo) k++; const u = (alvo - ac[k]) / Math.max(1e-6, (ac[k + 1] ?? ac[k]) - ac[k]); return Math.min(f.fim, Math.max(f.inicio, (a + k + Math.min(1, Math.max(0, u))) * passo)); };
    f.palavras.forEach((p, i) => {
      const ini = tempo(B[i] + 1e-6), fim = tempo(B[i + 1] - 1e-6);
      p.inicio = +ini.toFixed(3); p.fim = +Math.max(ini + 0.04, ini + (fim - ini) * 0.96).toFixed(3);
      // a parte mais forte da palavra (percentil 80), para uma pausa curta lá dentro não a apagar
      const xs = []; for (let j = Math.floor(p.inicio / passo); j < Math.min(v.length, Math.ceil(p.fim / passo)); j++) xs.push(db(j)); xs.sort((x, y) => x - y);
      if (xs.length) medidas.push({ p, x: xs[Math.floor(xs.length * 0.8)] });
    });
  }
  if (!medidas.length) return null;
  const xs = medidas.map(m => m.x).sort((a, b) => a - b), q = t => xs[Math.floor((xs.length - 1) * t)], meio = q(0.5), alcance = Math.max(6, q(0.9) - meio, meio - q(0.1));
  for (const { p, x } of medidas) { const s = 0.5 + 0.42 * Math.max(-1, Math.min(1.1, (x - meio) / alcance)); p.intensidade = +Math.max(p.intensidade > 0.8 ? p.intensidade : 0.2, s).toFixed(2); }
  n.origem = { ...n.origem, analise: 'legendas+som' };
  return n;
}
