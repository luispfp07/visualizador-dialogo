// As fontes do lettering. Cada voz começa com a que sai do seu modo de falar (Dito ou Dito Serif) e pode trocar por qualquer outra.
// As derivadas nasceram de um só desenho de fontes livres que não são variáveis; ferramentas/fontes/ criou-lhes os eixos wght, wdth, ANGL, ROND, WOBL e slnt.
// haste: espessura da haste (em) por peso, para nenhuma letra ficar num fio. tinta: até onde a tinta chega acima e abaixo da linha (em).
const fonte = (nome, css, ficheiro, mais = {}) => ({ nome, css, familia: `"${css}"`, ficheiro: `fontes/${ficheiro}.woff2`, ...mais });
const derivada = (nome, chave, haste, [MA, M, ma, asc, ij, x, desc]) => fonte(`Dito ${nome}`, `Dito ${nome}`, `Dito${chave}`, { curto: nome, amostra: `Amostra ${nome}`, derivada: true, haste, tinta: { MA, M, ma, asc, ij, x, desc } });
export const FONTES = Object.freeze({
  dito: fonte('Dito', 'Dito', 'Dito-sub', { curto: 'Dito', amostra: 'Dito' }),
  serif: fonte('Dito Serif', 'Dito Serif', 'DitoSerif-sub', { curto: 'Serif', amostra: 'Dito Serif' }),
  cursiva: derivada('Cursiva', 'Cursiva', [[308, .068], [400, .095], [571, .135], [700, .165], [808, .195]], [.95, .73, .71, .72, .68, .53, .25]),
  mao: derivada('Mão', 'Mao', [[255, .053], [400, .096], [519, .123], [700, .165], [765, .182]], [.88, .73, .80, .81, .71, .58, .40]),
  maquina: derivada('Máquina', 'Maquina', [[242, .048], [400, .095], [724, .172]], [.99, .75, .83, .77, .80, .56, .29]),
  contraste: derivada('Contraste', 'Contraste', [[337, .077], [400, .096], [646, .152], [900, .22]], [.95, .75, .84, .80, .76, .55, .27]),
  gotica: derivada('Gótica', 'Gotica', [[266, .055], [400, .095], [462, .109], [676, .159]], [.91, .74, .75, .71, .73, .56, .18]),
  deco: derivada('Déco', 'Deco', [[226, .043], [400, .095], [567, .134], [805, .194]], [.97, .73, .80, .79, .77, .56, .24]),
  bd: derivada('BD', 'BD', [[301, .068], [400, .096], [554, .131], [758, .18]], [.95, .65, .93, .67, .65, .64, .15]),
  digital: derivada('Digital', 'Digital', [[218, .04], [400, .095], [534, .126], [741, .176]], [.99, .72, .82, .77, .76, .54, .24]),
});
export const eFonte = k => typeof k === 'string' && Object.hasOwn(FONTES, k);
/** Os ficheiros por chave, para as exportações. */
export const FICHEIROS = Object.fromEntries(Object.entries(FONTES).map(([k, f]) => [k, f.ficheiro]));

/** As fontes escolhidas à mão numa cena, mais as duas automáticas. */
export function fontesDaCena(d) {
  const a = (d && d.ajustes) || {}, usadas = new Set(['dito', 'serif']);
  for (const c of [a.cena, ...Object.values(a.vozes || {}), ...Object.values(a.frases || {})]) if (c && eFonte(c.fonte)) usadas.add(c.fonte);
  return [...usadas];
}
/** Espessura da haste (em) de uma derivada neste peso. */
export function hasteDe(k, peso) {
  const h = FONTES[k].haste; let i = h.findIndex(([w]) => w >= peso); if (i < 0) return h.at(-1)[1]; if (!i) return h[0][1];
  const [a, x] = h[i - 1], [b, y] = h[i]; return x + (y - x) * (peso - a) / (b - a);
}

const prontas = new Set(['dito', 'serif']); // estas duas carregam-se ao abrir a app
/** Descarrega as fontes que faltam. null: já cá estão todas. As letras só se podem medir depois. */
export function pedirFontes(chaves) {
  const faltam = chaves.filter(k => !prontas.has(k)); if (!faltam.length) return null;
  return Promise.all(faltam.map(async k => { const r = await document.fonts.load(`100px ${FONTES[k].familia}`, 'ABÇÃ'); if (!r.length) throw new Error('fonte por carregar: ' + k); prontas.add(k); }));
}
/** Só as regras das fontes que aparecem neste pedaço de HTML: cada uma pesa cerca de 1 MB. */
export const cssDasFontes = (fontes, html) => Object.keys(fontes).filter(k => k === 'dito' || html.includes(FONTES[k].css)).map(k => fontes[k]).join('');
