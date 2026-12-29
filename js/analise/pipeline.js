// A análise toda, pela ordem do caderno: som → voz isolada → quem fala → texto → medidas → emoção → .json.
// Recebe as bibliotecas de fora (tf = transformers.js, ort = onnxruntime, py = Pyodide com as regras carregadas),
// para correr igual no trabalhador do browser e nos testes em Node.
import { separarVoz, DEMUCS } from './demucs.js';
import { reamostrar, paraMono } from './reamostrar.js';
import { trocosDeFala, regioesDeFala, falaBaixa, transcrever, acertarTempos, emocaoDoSom, emocaoDoTexto, SR, MODELOS } from './modelos.js';

import { alinharPalavras, ALINHADORES } from './alinhar.js';
import { normalizar } from '../dados.js';

// vogal prolongada: só com o alinhador (wav2vec2, como o WhisperX do caderno); sem ele os tempos do Whisper não chegam
export const VOGAL_PROLONGADA = true;
const NOME_LINGUA = { pt: 'português', en: 'inglês', es: 'espanhol', fr: 'francês' };

// etapas e o peso de cada uma na barra (tempo medido num portátil de 4 núcleos, sem placa gráfica)
export const ETAPAS = [
  ['isolar', 'A separar a voz da música e dos ruídos', 0.40],
  ['vozes', 'A descobrir quem fala', 0.08],
  ['transcrever', 'A transcrever', 0.27],
  ['alinhar', 'A acertar o tempo de cada palavra', 0.03],
  ['medir', 'A medir a voz', 0.06],
  ['emocao', 'A ler a emoção', 0.14],
  ['juntar', 'A juntar tudo', 0.02],
];

// entre JS e Python, os dados passam em JSON (null ↔ None, sem surpresas); só o som passa como Float32Array
const pyJson = (py, codigo) => JSON.parse(py.runPython(codigo));
const paraPy = (py, nome, v) => py.globals.set(nome, JSON.stringify(v));

// intermedios (opcional): guarda/reaproveita o som isolado, os troços e as palavras (para os testes não repetirem horas de trabalho)
export async function analisar({ tf, ort, py, sessao, audio, vozes = 2, idioma = 'auto', isolar = true, nome = 'cena', aoProgresso = () => {}, aoAviso = () => {}, cancelado = () => false, intermedios = {} }) {
  py.runPython('import json, analise_web as aw, dialogo_voz as dv');
  const T = {}, t0 = Date.now();
  let feito = 0;
  const etapa = async (id, fn) => {
    const [, rotulo, peso] = ETAPAS.find(e => e[0] === id), ti = Date.now();
    aoProgresso({ etapa: id, rotulo, fracao: feito, parcial: 0 });
    const r = await fn(p => aoProgresso({ etapa: id, rotulo, fracao: feito + peso * Math.min(1, p), parcial: p }));
    feito += peso; T[id] = Math.round((Date.now() - ti) / 100) / 10;
    return r;
  };

  // 1. isolar a voz (Demucs a 44,1 kHz) e passar a 16 kHz mono
  const { l, r } = audio; // Float32Array a 44,1 kHz
  let voz16 = intermedios.voz16;
  if (voz16) await etapa('isolar', async () => voz16);
  else if (isolar) {
    voz16 = await etapa('isolar', async p => {
      const s = await sessao('demucs');
      const v = await separarVoz(ort, s, l, r, x => p(0.95 * x), cancelado);
      await s.release?.();
      const m = reamostrar(paraMono(v.l, v.r), DEMUCS.sr, SR); p(1); return m;
    });
  } else voz16 = await etapa('isolar', async () => reamostrar(paraMono(l, r), DEMUCS.sr, SR));
  intermedios.voz16 = voz16;

  // 2. quem fala
  const { trocos, mapa, infoVozes, regioes } = await etapa('vozes', async p => {
    const segs = intermedios.segs || await trocosDeFala(tf, voz16, p, cancelado);
    if (intermedios.fala) segs.fala = intermedios.fala;
    intermedios.segs = segs; intermedios.fala = segs.fala;
    if (!segs.length) throw new Error('Não encontrei fala neste vídeo.');
    paraPy(py, 'segs_js', segs.map(s => [s.a, s.b])); paraPy(py, 'E_js', segs.map(s => s.e));
    const res = pyJson(py, `r = aw.separar_vozes(json.loads(segs_js), json.loads(E_js), ${Math.max(1, vozes | 0)})\njson.dumps([[list(t) for t in r[0]], r[1], r[2]])`);
    return { trocos: res[0], mapa: res[1], infoVozes: res[2], regioes: regioesDeFala(segs, falaBaixa(voz16)) };
  });

  // 3. transcrever
  if (!intermedios.words) {
    const tr = await etapa('transcrever', p => transcrever(tf, voz16, regioes, idioma, p, cancelado));
    intermedios.words = tr.palavras; intermedios.idioma = tr.idioma; intermedios.probIdioma = tr.prob;
  } else await etapa('transcrever', async () => {});
  if (intermedios.idioma) idioma = intermedios.idioma;
  // o Whisper às vezes dá a uma palavra no fim do vídeo um tempo para lá do fim (visto numa cena de 197 s: "Tchau." aos 217 s)
  const fimSom = voz16.length / SR;
  let words = acertarTempos(intermedios.words.filter(w => w.start < fimSom - 0.05).map(w => ({ ...w, end: Math.min(w.end, fimSom) })), voz16), alinhador = null;
  if (VOGAL_PROLONGADA && ALINHADORES[idioma]) {
    const al = await etapa('alinhar', p => alinharPalavras(tf, voz16, words, idioma, p, cancelado));
    words = al.palavras.map(({ alinhada, ...w }) => w); alinhador = `${al.modelo} (${al.alinhadas} de ${words.length} palavras)`;
  } else await etapa('alinhar', async () => {});
  if (intermedios.probIdioma) aoAviso(`Língua detetada: ${NOME_LINGUA[idioma]} (${Math.round(100 * intermedios.probIdioma[idioma])}% de certeza). Se não for, escolhe a língua e analisa de novo.`);
  if (!words.length) throw new Error('Não encontrei palavras neste vídeo.');

  // 4. medidas (as curvas do Praat, em numpy) e as frases
  const pedidos = await etapa('medir', async p => {
    py.globals.set('x_js', voz16); paraPy(py, 'words_js', words); paraPy(py, 'trocos_js', trocos); paraPy(py, 'mapa_js', mapa);
    py.runPython(`C = aw.curvas(x_js.to_py())
WS, INFO_P = aw.palavras(json.loads(words_js), [tuple(t) for t in json.loads(trocos_js)], json.loads(mapa_js), ${Math.max(1, vozes | 0)})`);
    p(0.8);
    return pyJson(py, `t, x = aw.pedidos_de_emocao(WS, C, "${idioma}")\njson.dumps([[list(a) for a in t], x])`);
  });
  const [trechos, textos] = pedidos;

  // 5. emoção: som (emotion2vec) e, em inglês, texto
  const { emocoes, respostasTexto } = await etapa('emocao', async p => {
    // o texto primeiro: é um modelo pequeno, e assim o emotion2vec (650 MB) é o último a ocupar memória
    const modeloTexto = idioma === 'en' ? MODELOS.emocaoTexto : idioma === 'pt' && MODELOS.emocaoTextoPt.ligado ? MODELOS.emocaoTextoPt : null;
    const ingles = modeloTexto && textos.length; // (nome antigo: agora é "há modelo de texto para esta língua")
    const respostasTexto = ingles ? await emocaoDoTexto(tf, textos, x => p(0.2 * x), modeloTexto) : null;
    const s = await sessao('emocao');
    const emocoes = await emocaoDoSom(ort, s, voz16, trechos, 1.0, x => p(ingles ? 0.2 + 0.8 * x : x), cancelado);
    await s.release?.();
    return { emocoes, respostasTexto };
  });

  // 6. construir o .json com as regras do caderno
  return etapa('juntar', async () => {
    T.total = Math.round((Date.now() - t0) / 100) / 10;
    const origem = {
      ficheiro: nome, voz_isolada: isolar, analise: 'browser',
      idioma_detetado: intermedios.probIdioma ? { idioma, probabilidades: intermedios.probIdioma } : null,
      modelos: { transcricao: MODELOS.whisper.repo, vozes: `${MODELOS.segmentacao.repo} + ${MODELOS.vozes.repo}`, emocao: MODELOS.emocao.repo,
        emocao_texto: respostasTexto ? (idioma === 'en' ? MODELOS.emocaoTexto.repo : MODELOS.emocaoTextoPt.repo) : null, alinhamento: alinhador, isolamento: isolar ? 'htdemucs (onnx)' : null },
      separacao_vozes: infoVozes,
    };
    paraPy(py, 'emo_js', emocoes); paraPy(py, 'txt_js', respostasTexto || {}); paraPy(py, 'origem_js', origem); paraPy(py, 'tempos_js', T);
    const json = py.runPython(`D = aw.construir(WS, C, "${idioma}", json.loads(emo_js), json.loads(txt_js), json.loads(origem_js), json.loads(tempos_js))
D["origem"]["separacao_vozes"].update(INFO_P)
json.dumps(D, ensure_ascii=False, default=lambda o: o.item() if hasattr(o, "item") else str(o))`);
    const D = normalizar(JSON.parse(json)); // cada frase com o seu id (as correções da app procuram as frases por id)
    // sem alinhador (língua sem modelo ou desligado), a vogal prolongada não se marca; corrige-se à mão
    if (!alinhador) { D.frases.forEach(f => f.palavras.forEach(w => { w.prolongar = -1; })); D.origem.vogal_prolongada = 'desligada (sem alinhador para esta língua)'; }
    return D;
  });
}
