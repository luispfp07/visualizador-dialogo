// Desfazer/refazer (até 60 passos) e guarda automática no próprio browser (IndexedDB).
export function criarHistorico(inicial, limite = 60) {
  let atual = inicial; const atras = [], frente = [];
  return {
    get atual() { return atual; },
    fazer(novo, mensagem = '') { atras.push({ estado: atual, mensagem }); if (atras.length > limite) atras.shift(); frente.length = 0; atual = novo; return atual; },
    desfazer() { if (!atras.length) return null; const p = atras.pop(); frente.push({ estado: atual, mensagem: p.mensagem }); atual = p.estado; return { estado: atual, mensagem: p.mensagem }; },
    refazer() { if (!frente.length) return null; const p = frente.pop(); atras.push({ estado: atual, mensagem: p.mensagem }); atual = p.estado; return { estado: atual, mensagem: p.mensagem }; },
    get podeDesfazer() { return atras.length > 0; },
    get podeRefazer() { return frente.length > 0; },
    limpar(novo) { atras.length = 0; frente.length = 0; atual = novo; },
  };
}

const BD = 'visualizador-dialogo', LOJA = 'sessoes';
function abrir() {
  return new Promise((res, rej) => {
    if (!('indexedDB' in globalThis)) return rej(new Error('sem IndexedDB'));
    const r = indexedDB.open(BD, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(LOJA);
    r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
  });
}
export async function guardarLocal(chave, dialogo) {
  try {
    const db = await abrir();
    await new Promise((res, rej) => { const t = db.transaction(LOJA, 'readwrite'); t.objectStore(LOJA).put({ dialogo, quando: Date.now() }, chave); t.oncomplete = res; t.onerror = () => rej(t.error); });
    return true;
  } catch { return false; }
}
export async function lerLocal(chave) {
  try {
    const db = await abrir();
    return await new Promise((res) => { const r = db.transaction(LOJA).objectStore(LOJA).get(chave); r.onsuccess = () => res(r.result || null); r.onerror = () => res(null); });
  } catch { return null; }
}
// O som de uma gravação do microfone, ao lado da sessão dela: sem ele, ao retomar só havia texto.
export async function guardarSom(chave, ficheiro) {
  try {
    const db = await abrir();
    await new Promise((res, rej) => { const t = db.transaction(LOJA, 'readwrite'); t.objectStore(LOJA).put({ som: ficheiro, nome: ficheiro.name, quando: Date.now() }, 'som|' + chave); t.oncomplete = res; t.onerror = t.onabort = () => rej(t.error); });
    return true;
  } catch { return false; }
}
export async function lerSom(chave) { const r = await lerLocal('som|' + chave); return r && r.som ? new File([r.som], r.nome, { type: r.som.type }) : null; }
// A sessão mais recente de um ficheiro: a chave dele, ou uma das que nasceram de o abrir outra vez "sem as correções".
export async function lerSessao(base) {
  return (await listarLocal(Infinity)).find(s => s.chave === base || s.chave.startsWith(base + '#')) || null;
}
export async function apagarLocal(chave) {
  try { const db = await abrir(); db.transaction(LOJA, 'readwrite').objectStore(LOJA).delete(chave); } catch { /* sem guarda local */ }
}
// As sessões guardadas neste browser, da mais recente para a mais antiga (para continuar onde se ficou).
export async function listarLocal(limite = 5) {
  try {
    const db = await abrir();
    const todas = await new Promise(res => {
      const r = [], c = db.transaction(LOJA).objectStore(LOJA).openCursor();
      c.onsuccess = () => { const k = c.result; if (!k) return res(r); const v = k.value; if (v && v.dialogo && Array.isArray(v.dialogo.frases)) r.push({ chave: k.key, quando: v.quando, dialogo: v.dialogo }); k.continue(); };
      c.onerror = () => res(r);
    });
    return todas.sort((a, b) => b.quando - a.quando).slice(0, limite);
  } catch { return []; }
}
