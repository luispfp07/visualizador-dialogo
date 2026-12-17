// Ler, validar e guardar o ficheiro de diálogo (.dialogo.json), o mesmo formato do caderno.
// Acrescenta só o que a app precisa: um id estável por frase (para os ajustes de frase sobreviverem às correções).

export class ErroDados extends Error {}

export function lerDialogo(texto) {
  let d;
  try { d = JSON.parse(texto); } catch { throw new ErroDados('Este ficheiro não é um ficheiro de diálogo: não se lê como .json. Escolhe o .json que saiu do caderno de análise.'); }
  if (!d || typeof d !== 'object' || !Array.isArray(d.frases)) {
    throw new ErroDados('Este .json não é um ficheiro de diálogo: não tem a lista de frases. Escolhe o .json que saiu do caderno de análise.');
  }
  return normalizar(d);
}

export function normalizar(d) {
  const usados = new Set(d.frases.map(f => f && f.id).filter(Boolean));
  let n = 1;
  const novoId = () => { let id; do { id = 'f' + String(n++).padStart(3, '0'); } while (usados.has(id)); usados.add(id); return id; };
  for (const f of d.frases) {
    if (!f.id) f.id = novoId();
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
