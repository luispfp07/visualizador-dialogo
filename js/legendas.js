// Legendas .srt / .vtt: ler (para começar sem a análise) e escrever (para o YouTube, o Premiere, etc.).
// Uma legenda só diz quando a frase começa e acaba: o tempo de cada palavra é repartido pelo seu tamanho.
import { ErroDados, normalizar } from './dados.js';

const r3 = x => +x.toFixed(3);
const LETRAS = 'ABCDEFGHI';
const segundos = t => { const m = t.trim().match(/^(?:(\d+):)?(\d{1,2}):(\d{1,2})[.,](\d{1,3})$/); return m ? (+m[1] || 0) * 3600 + +m[2] * 60 + +m[3] + +m[4].padEnd(3, '0') / 1000 : NaN; };

// reparte [inicio, fim] pelas palavras de um texto, na proporção das letras
export function palavrasDe(texto, inicio, fim) {
  const ps = String(texto).split(/\s+/).filter(Boolean), pesos = ps.map(p => 2 + [...p].length), total = pesos.reduce((a, b) => a + b, 0);
  let t = inicio;
  return ps.map((p, i) => {
    const dur = (fim - inicio) * pesos[i] / total, a = t; t += dur;
    const letras = p.replace(/[^\p{L}]/gu, ''), gritada = letras.length > 1 && letras === letras.toUpperCase() && letras !== letras.toLowerCase();
    return { texto: p, inicio: r3(a), fim: r3(a + dur * 0.94), intensidade: gritada ? 0.9 : /!/.test(p) ? 0.7 : 0.5, prolongar: -1, momento: false, medidas: {} };
  });
}
export const fraseNova = (id, voz, texto, inicio, fim) => ({ id, voz, momento: false, momento_tipo: null, emocao: 'neutro', emocao_mistura: { neutro: 1 }, ritmo: 0.5, inicio: r3(inicio), fim: r3(fim), pausa_antes: 0, palavras: palavrasDe(texto, inicio, fim), medidas: {} });

// Cada bloco vai de uma linha de tempo à seguinte. Aceita ficheiros sem linhas em branco entre legendas:
// o número (ou o nome) que antecede o tempo não é fala.
function blocosDe(texto) {
  const ls = String(texto).replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').split('\n').map(l => l.trim()), tempos = [], r = [];
  ls.forEach((l, i) => { if (l.includes('-->')) tempos.push(i); });
  tempos.forEach((i, k) => {
    const fim = tempos[k + 1] ?? ls.length; let a = i + 1; while (a < fim && !ls[a]) a++;
    let b = a; while (b < fim && ls[b]) b++;
    if (b === fim && k + 1 < tempos.length && /^\d+$/.test(ls[b - 1])) b--; // sem linha em branco: o número da legenda seguinte
    r.push({ tempo: ls[i], linhas: ls.slice(a, b) });
  });
  return r;
}
const limpar = l => l.replace(/<[^>]+>|\{\\[^}]*\}/g, '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').trim();
const ETIQUETA = /^([\p{Lu}][\p{L}\d.' -]{0,24}):\s+(.+)$/u, chaveNome = n => n.trim().toLowerCase();

export function lerLegendas(texto, nome = 'legendas') {
  const blocos = blocosDe(texto), nomes = new Map(), frases = []; let aMais = 0;
  const vozDe = n => { const k = chaveNome(n); if (!nomes.has(k)) { if (nomes.size >= 9) aMais++; nomes.set(k, { id: LETRAS[Math.min(nomes.size, 8)], nome: n.trim() }); } return nomes.get(k).id; };
  // "Atenção: o comboio vai partir" é fala. Só é nome de pessoa em maiúsculas (RUI:) ou se voltar a aparecer, com 3 palavras no máximo.
  const vezes = new Map();
  for (const b of blocos) for (const l of b.linhas) { const m = limpar(l).replace(/^[-–—]\s*/, '').match(ETIQUETA); if (m) vezes.set(chaveNome(m[1]), (vezes.get(chaveNome(m[1])) || 0) + 1); }
  const eNome = n => n.trim().split(/\s+/).length <= 3 && (/^[^\p{Ll}]{2,}$/u.test(n.trim()) || vezes.get(chaveNome(n)) > 1);
  for (const { tempo, linhas } of blocos) {
    const [de, resto] = tempo.split('-->'), a = segundos(de), z = segundos((resto || '').trim().split(/\s+/)[0] || '');
    if (!(z > a)) continue;
    let falas = [];
    for (const l of linhas) {
      const v = l.match(/<v(?:\.[^ >]*)?\s+([^>]+)>/i);
      let s = limpar(l);
      const traco = /^[-–—]\s*/.test(s); s = s.replace(/^[-–—]\s*/, '');
      let n = v ? null : s.match(ETIQUETA); if (n && !eNome(n[1])) n = null;
      if (n) s = n[2];
      if (!s) continue;
      const quem = v ? v[1] : n ? n[1] : null;
      if (quem || traco || !falas.length) falas.push({ quem, traco, s }); else falas.at(-1).s += ' ' + s;
    }
    // duas falas com travessão na mesma legenda = duas pessoas; o tempo reparte-se pelo tamanho
    const total = falas.reduce((x, f) => x + f.s.length, 0); let t = a;
    falas.forEach((f, k) => {
      const dur = (z - a) * f.s.length / total;
      frases.push(fraseNova(undefined, f.quem ? vozDe(f.quem) : f.traco && falas.length > 1 ? LETRAS[k % 2] : 'A', f.s, t, t + dur)); t += dur;
    });
  }
  if (!frases.length) throw new ErroDados('Não encontrei legendas neste ficheiro. Escolhe um .srt ou .vtt com tempos (00:00:01,000 --> 00:00:03,000).');
  frases.sort((x, y) => x.inicio - y.inicio);
  let ant = 0; for (const f of frases) { f.pausa_antes = r3(Math.max(0, f.inicio - ant)); ant = f.fim; }
  const vozes = [...new Set(frases.map(f => f.voz))].sort().map(id => { const n = [...nomes.values()].find(x => x.id === id); return n ? { id, nome: n.nome } : { id }; });
  return normalizar({ formato: 'dialogo-voz', versao: 1, origem: { ficheiro: nome, analise: 'legendas', duracao: 0, ...(aMais ? { vozes_a_mais: aMais } : {}) }, vozes, frases });
}

const carimbo = (t, sep) => { const ms = Math.max(0, Math.round(t * 1000)), p = (x, n = 2) => String(x).padStart(n, '0'); return `${p(Math.floor(ms / 3600000))}:${p(Math.floor(ms / 60000) % 60)}:${p(Math.floor(ms / 1000) % 60)}${sep}${p(ms % 1000, 3)}`; };
// no máximo 42 letras por linha e 2 linhas por legenda; uma frase maior parte-se em várias legendas
function legendasDe(d, LINHA = 42) {
  const r = [];
  for (const f of d.frases) {
    let linhas = [[]], comp = 0; const grupos = [];
    for (const w of f.palavras) {
      const n = [...w.texto].length;
      if (comp && comp + 1 + n > LINHA) { if (linhas.length === 2) { grupos.push(linhas); linhas = [[]]; } else linhas.push([]); comp = 0; }
      linhas.at(-1).push(w); comp += (comp ? 1 : 0) + n;
    }
    if (linhas[0].length) grupos.push(linhas);
    for (const g of grupos) { const ws = g.flat(); r.push({ voz: f.voz, a: Math.min(...ws.map(w => w.inicio)), b: Math.max(...ws.map(w => w.fim)), linhas: g.map(l => l.map(w => w.texto).join(' ')) }); }
  }
  r.sort((x, y) => x.a - y.a);
  // 0,3 s de folga no fim para se conseguir ler, sem tapar a seguinte
  r.forEach((l, i) => { const nx = r[i + 1]; l.b = Math.max(l.b, Math.min(l.b + 0.3, nx ? nx.a : Infinity)); });
  return r;
}
export const escreverSrt = d => legendasDe(d).map((l, i) => `${i + 1}\r\n${carimbo(l.a, ',')} --> ${carimbo(l.b, ',')}\r\n${l.linhas.join('\r\n')}\r\n`).join('\r\n');
export function escreverVtt(d) {
  const nome = id => ((d.vozes || []).find(v => v.id === id) || {}).nome || `Voz ${id}`, esc = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  return 'WEBVTT\n\n' + legendasDe(d).map(l => `${carimbo(l.a, '.')} --> ${carimbo(l.b, '.')}\n<v ${esc(nome(l.voz))}>${l.linhas.map(esc).join('\n')}\n`).join('\n');
}
