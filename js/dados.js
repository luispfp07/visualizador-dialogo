// Ler, validar e guardar o ficheiro de diálogo (.dialogo.json), o mesmo formato do caderno.
// Acrescenta só o que a app precisa: um id estável por frase (para os ajustes de frase sobreviverem às correções).

export class ErroDados extends Error {}

export function lerDialogo(texto) {
  let d;
  try { d = JSON.parse(texto); } catch { throw new ErroDados('Este ficheiro não é um ficheiro de diálogo: não se lê como .json. Escolhe o .json que saiu do caderno de análise.'); }
  if (!d || typeof d !== 'object' || !Array.isArray(d.frases)) {
    throw new ErroDados('Este .json não é um ficheiro de diálogo: não tem a lista de frases. Escolhe o .json que saiu do caderno de análise.');
  }
  reparar(d);
  return normalizar(d);
}

// Texto de um ficheiro: UTF-8 e UTF-16; se não for, Windows-1252, comum em legendas portuguesas.
export function lerTexto(buffer) {
  const u = new Uint8Array(buffer);
  if (u[0] === 0xFF && u[1] === 0xFE) return new TextDecoder('utf-16le').decode(u);
  if (u[0] === 0xFE && u[1] === 0xFF) return new TextDecoder('utf-16be').decode(u);
  try { return new TextDecoder('utf-8', { fatal: true }).decode(u); } catch { return new TextDecoder('windows-1252').decode(u); }
}
// Marca curta do conteúdo (FNV-1a), para reconhecer o mesmo ficheiro.
export function marca(texto) { let h = 0x811c9dc5; for (let i = 0; i < texto.length; i++) h = Math.imul(h ^ texto.charCodeAt(i), 0x01000193); return (h >>> 0).toString(36); }

// Preenche o que falta e recusa o que não se consegue adivinhar, dizendo em que frase está o problema.
function reparar(d) {
  const num = x => typeof x === 'number' && isFinite(x), mau = (i, m) => { throw new ErroDados(`A frase ${i + 1} deste ficheiro ${m}. Corrige-a no .json ou volta a exportá-lo.`); };
  d.frases.forEach((f, i) => {
    if (!f || typeof f !== 'object' || Array.isArray(f)) mau(i, 'está vazia ou estragada');
    if (!Array.isArray(f.palavras)) f.palavras = [];
    f.palavras.forEach(p => { if (!p || typeof p.texto !== 'string') mau(i, 'tem uma palavra sem texto'); });
    f.palavras = f.palavras.filter(p => p.texto.trim());
    const ps = f.palavras, sem = ps.filter(p => !num(p.inicio) || !num(p.fim));
    if (sem.length) {
      if (!num(f.inicio) || !num(f.fim) || f.fim <= f.inicio) mau(i, 'não tem tempos');
      const passo = (f.fim - f.inicio) / ps.length; ps.forEach((p, k) => { p.inicio = f.inicio + k * passo; p.fim = p.inicio + passo * 0.94; });
    }
    for (const p of ps) { if (p.inicio < 0) p.inicio = 0; if (p.fim <= p.inicio) p.fim = p.inicio + 0.05; if (!num(p.intensidade)) p.intensidade = 0.5; if (!num(p.prolongar)) p.prolongar = -1; if (!p.medidas) p.medidas = {}; }
    if (ps.length) { if (!num(f.inicio)) f.inicio = Math.min(...ps.map(p => p.inicio)); if (!num(f.fim) || f.fim <= f.inicio) f.fim = Math.max(...ps.map(p => p.fim)); }
    if (typeof f.voz !== 'string' || !f.voz) f.voz = 'A';
    if (!f.emocao) f.emocao = 'neutro';
    if (!f.emocao_mistura || typeof f.emocao_mistura !== 'object') f.emocao_mistura = { [f.emocao]: 1 };
    if (!num(f.ritmo)) f.ritmo = 0.5; if (!f.medidas) f.medidas = {};
  });
  d.frases = d.frases.filter(f => f.palavras.length);
  if (!d.frases.length) throw new ErroDados('Este ficheiro de diálogo não tem nenhuma frase com texto.');
}

export function normalizar(d) {
  const usados = new Set(d.frases.map(f => f && f.id).filter(Boolean));
  let n = 1;
  const novoId = () => { let id; do { id = 'f' + String(n++).padStart(3, '0'); } while (usados.has(id)); usados.add(id); return id; };
  const vistos = new Set();
  for (const f of d.frases) {
    if (!f.id || vistos.has(f.id)) f.id = novoId(); // dois iguais: as correções iam parar à primeira
    vistos.add(f.id);
    if (!Array.isArray(f.palavras)) f.palavras = [];
  }
  return d;
}

export function novoIdFrase(d) {
  const usados = new Set(d.frases.map(f => f.id));
  let n = d.frases.length + 1, id;
  do { id = 'f' + String(n++).padStart(3, '0'); } while (usados.has(id));
  return id;
}

export const serializar = d => JSON.stringify(d, null, 1);

export function duracao(d) {
  let fim = 0;
  for (const f of d.frases) for (const p of f.palavras) if (p.fim > fim) fim = p.fim;
  return fim;
}
