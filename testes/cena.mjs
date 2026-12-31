// Uma cena inventada para os testes: 67 falas, duas vozes, dúvidas, pausas e uma fala de uma só palavra.
// Substitui a transcrição de um filme, que não pode ir no pacote. Sai sempre igual.
const FALAS = ['Onde é que andaste?', 'Fui só ali abaixo.', 'Ali abaixo?', 'Sim.', 'Já passa da meia-noite!', 'Eu sei, desculpa.', 'Não atendeste o telefone.', 'Ficou sem bateria.'];
const ESPECIAIS = { 24: 'Diz lá isso já.', 27: 'Eu sou tua irmã!' };
export function cenaTeste() {
  let t = 1.2, n = 0; const frases = [];
  for (let i = 0; i < 67; i++) {
    const palavras = (ESPECIAIS[i] || FALAS[i % FALAS.length]).split(' ').map(texto => { const inicio = +t.toFixed(3), fim = +(t + 0.12 + 0.05 * texto.length).toFixed(3); t = fim + 0.04; n++; return { texto, inicio, fim, intensidade: +(0.25 + 0.7 * ((n * 37) % 100) / 100).toFixed(2), prolongar: -1, momento: false, medidas: { tom_hz: 140 + (n * 53) % 120, variacao_tom_st: 2, confianca_transcricao: n % 9 ? 0.93 : +(0.05 + (n % 30) / 100).toFixed(2) } }; });
    frases.push({ voz: i % 2 ? 'B' : 'A', momento: false, momento_tipo: null, emocao: ['neutro', 'raiva', 'medo', 'tristeza'][i % 4], emocao_mistura: { [['neutro', 'raiva', 'medo', 'tristeza'][i % 4]]: 1 }, ritmo: 0.5, inicio: palavras[0].inicio, fim: palavras.at(-1).fim, pausa_antes: 0.4, palavras, medidas: { confianca_emocao: i % 7 ? 0.8 : 0.2 } });
    t += i % 5 ? 0.4 : 1.8;
  }
  return JSON.stringify({ formato: 'dialogo-voz', versao: 1, origem: { ficheiro: 'cena de teste', idioma: 'pt' }, vozes: [{ id: 'A' }, { id: 'B' }], frases });
}
