// Passo Ajustar · sliders-espécime por característica da voz, em três âmbitos: cena, voz, esta frase.
// Cada slider mostra "am" desenhado em cinco valores do que ele mexe; o valor mais perto do atual fica aceso.
// Arrastar só pré-visualiza; largar guarda no .json (e pode desfazer-se).
import { ORIGEM, resolver, definir, repor, origemDe } from '../ajustes.js';

const $ = id => document.getElementById(id);
const num = (x, casas = 2) => (+x).toFixed(casas).replace(/\.?0+$/, '').replace('.', ',');

const FORMA_EMOCAO = { // como cada emoção mexe nas letras (o motor usa estas direções)
  raiva: v => `'ANGL' ${Math.round(50 * v)},'wght' 650`,
  alegria: v => `'YTUC' ${Math.round(712 + 24 * v)},'wdth' ${(100 + 7.5 * v).toFixed(0)},'wght' 600`,
  tristeza: v => `'YTLC' ${Math.round(514 - 45 * v)},'wght' ${Math.round(600 - 70 * v)},'ROND' ${Math.round(20 * v)}`,
  medo: v => `'WOBL' ${Math.round(10 * v)},'YOPQ' ${Math.round(79 - 23 * v)},'wght' 560`,
  surpresa: v => `'wdth' ${(100 + 17 * v).toFixed(0)},'YTUC' ${Math.round(712 + 24 * v)},'wght' 600`,
  nojo: v => `'wdth' ${(100 - 20 * v).toFixed(0)},'XOPQ' ${Math.round(96 - 15 * v)},'wght' 560`,
  neutro: () => `'wght' 600`,
};
const CARACT = [
  { k: 'expressividade', nome: 'Expressividade', sub: 'tudo de uma vez', min: 0, max: 1, passo: 0.05, amostras: [0, 0.25, 0.5, 0.75, 1], eixo: v => `'wght' ${Math.round(420 + 480 * v)},'wdth' ${(100 - 40 * v).toFixed(0)}`, txt: v => `${1 + Math.round(v * 4)}/5` },
  { k: 'intensidade', nome: 'Intensidade', sub: 'peso e tamanho', min: 0, max: 2, passo: 0.05, amostras: [0, 0.5, 1, 1.5, 2], eixo: v => `'wght' ${Math.round(300 + 350 * v)}`, txt: v => `${num(v)}×` },
  { k: 'ritmo', nome: 'Ritmo', sub: 'largura e espaço', min: 0, max: 2, passo: 0.05, amostras: [0, 0.5, 1, 1.5, 2], eixo: v => `'wdth' ${(100 - 35 * v).toFixed(0)},'wght' 600`, txt: v => `${num(v)}×` },
  { k: 'melodia', nome: 'Melodia', sub: 'vibrato nas notas longas', min: 0, max: 2, passo: 0.05, amostras: [0, 0.5, 1, 1.5, 2], eixo: v => `'WOBL' ${Math.round(17.5 * v)},'wght' 600`, txt: v => `${num(v)}×` },
  { k: 'emocao', nome: 'Emoção', sub: null, min: 0, max: 2, passo: 0.05, amostras: [0, 0.5, 1, 1.5, 2], eixo: null, txt: v => `${num(v)}×`, serif: true },
  { k: 'fluidez', nome: 'Fluidez', sub: 'Macio e Mão', min: 0, max: 0.2, passo: 0.01, amostras: [0, 0.05, 0.1, 0.15, 0.2], eixo: v => `'ROND' ${Math.round(500 * v)},'WOBL' ${Math.round(100 * v)},'wght' 600`, txt: v => v == null ? 'automática' : `${Math.round(v * 100)}%`, auto: true },
];
const EFEITOS = [
  ['massa', 'Massa', 'a palavra forte empurra as vizinhas'],
  ['letra', 'Letra prolongada', 'a letra esticada alarga'],
  ['atropelo', 'Atropelo', 'a voz que interrompe entra por cima'],
  ['anafora', 'Anáfora', 'o início repetido fica no sítio'],
  ['sussurro', 'Sussurro', 'leve e aberto'],
];

export function iniciarAjustar(app) {
  const caixa = $('especimes'), efeitos = $('efeitos-lista');
  let rascunho = null; // ajustes a ser arrastados (ainda não guardados)

  const frase = () => app.dialogo && app.dialogo.frases.find(f => f.id === app.sel);
  const vozAtual = () => (frase() || app.dialogo.frases[0] || { voz: 'A' }).voz;
  const alvo = () => app.ambito === 'cena' ? null : app.ambito === 'voz' ? vozAtual() : app.sel;
  // a "frase" que representa o âmbito, para ler o valor que se vê e de onde vem
  const representante = () => app.ambito === 'cena' ? { id: '\u0000', voz: '\u0000' } : app.ambito === 'voz' ? { id: '\u0000', voz: vozAtual() } : frase();
  const nomeNivel = n => ({ cena: 'da cena', voz: `da voz ${vozAtual()}`, frase: 'desta frase', origem: 'de origem' })[n];
  const nomeAmbito = () => ({ cena: 'cena', voz: `voz ${vozAtual()}`, frase: 'esta frase' })[app.ambito];

  function guardar(ajustes, mensagem) { rascunho = null; app.alterar({ ...app.dialogo, ajustes }, mensagem); }
  function mexer(chave, valor) { rascunho = definir(rascunho || app.dialogo.ajustes, app.ambito, alvo(), chave, valor); app.preverAjustes(rascunho); }

  function linhaCaract(c, r, aj) {
    const valor = r[c.k], de = origemDe(aj, representante(), c.k), eixo = c.eixo || FORMA_EMOCAO[(frase() || {}).emocao] || FORMA_EMOCAO.raiva;
    const sub = c.sub || `forma: ${(frase() && frase().emocao) || 'raiva'}`;
    const wrap = document.createElement('div'); wrap.className = 'esp';
    const lab = document.createElement('div'); lab.className = 'lab';
    const idr = 'aj-' + c.k;
    const b = document.createElement('b'); const l = document.createElement('label'); l.htmlFor = idr; l.textContent = c.nome; b.append(l);
    const vem = document.createElement('span'); vem.className = 'vem';
    const val = document.createElement('span'); val.textContent = `${c.txt(valor)} · ${nomeNivel(de)}`;
    vem.append(val);
    if (de === app.ambito) {
      const bt = document.createElement('button'); bt.type = 'button'; bt.textContent = 'Repor';
      bt.setAttribute('aria-label', `Repor ${c.nome} (${nomeAmbito()})`);
      bt.addEventListener('click', () => guardar(repor(app.dialogo.ajustes, app.ambito, alvo(), c.k), `${c.nome} reposta (${nomeAmbito()})`));
      vem.append(' ', bt);
    }
    lab.append(b, sub, vem);
    const faixa = document.createElement('div'); faixa.className = 'faixa';
    const am = document.createElement('div'); am.className = 'amostras'; am.setAttribute('aria-hidden', 'true');
    const efetivo = valor ?? 0.1;
    const perto = c.amostras.reduce((m, x, i) => Math.abs(x - efetivo) < Math.abs(c.amostras[m] - efetivo) ? i : m, 0);
    c.amostras.forEach((x, i) => {
      const s = document.createElement('span'); s.textContent = 'am'; s.style.fontVariationSettings = eixo(x);
      if (c.serif && (frase() || {}).voz && app.dialogo.vozes && (app.dialogo.vozes.find(v => v.id === frase().voz) || {}).modo?.estilo === 'expressiva') s.style.fontFamily = 'var(--tipo-lettering-serif)';
      if (i === perto) s.className = 'perto'; am.append(s);
    });
    const range = document.createElement('input');
    Object.assign(range, { type: 'range', id: idr, min: c.min, max: c.max, step: c.passo, value: efetivo });
    range.setAttribute('aria-valuetext', c.txt(valor));
    range.addEventListener('input', () => {
      mexer(c.k, +range.value); val.textContent = `${c.txt(+range.value)} · ${nomeNivel(app.ambito)}`; range.setAttribute('aria-valuetext', c.txt(+range.value));
      const p = c.amostras.reduce((m, x, i) => Math.abs(x - range.value) < Math.abs(c.amostras[m] - range.value) ? i : m, 0);
      am.querySelectorAll('span').forEach((s, i) => s.classList.toggle('perto', i === p));
    });
    range.addEventListener('change', () => guardar(rascunho, `${c.nome} ${c.txt(+range.value)} (${nomeAmbito()})`));
    faixa.append(am, range);
    if (c.auto) {
      const lb = document.createElement('label'); lb.className = 'auto';
      const cb = document.createElement('input'); cb.type = 'checkbox'; cb.checked = valor == null;
      cb.addEventListener('change', () => guardar(cb.checked ? definir(app.dialogo.ajustes, app.ambito, alvo(), c.k, null) : definir(app.dialogo.ajustes, app.ambito, alvo(), c.k, 0.1),
        cb.checked ? `${c.nome} automática (${nomeAmbito()})` : `${c.nome} fixa (${nomeAmbito()})`));
      lb.append(cb, 'Automática (vem da fala)'); faixa.append(lb);
    }
    wrap.append(lab, faixa);
    return wrap;
  }

  function linhaEfeito([k, nome, sub], r) {
    const lb = document.createElement('label'); lb.className = 'efeito'; lb.title = sub;
    const inp = document.createElement('input'); Object.assign(inp, { type: 'range', min: 0, max: 1, step: 0.05, value: r.efeitos[k] });
    const v = document.createElement('span'); v.textContent = Math.round(r.efeitos[k] * 100) + '%';
    inp.addEventListener('input', () => { mexer('efeitos.' + k, +inp.value); v.textContent = Math.round(inp.value * 100) + '%'; });
    inp.addEventListener('change', () => guardar(rascunho, `${nome} ${Math.round(inp.value * 100)}% (${nomeAmbito()})`));
    lb.append(nome, inp, v);
    return lb;
  }

  function desenhar() {
    if (!app.dialogo || app.passo !== 'ajustar') return;
    if (app.ambito === 'frase' && !frase()) app.ambito = 'cena';
    const aj = app.dialogo.ajustes, r = resolver(aj, representante());
    for (const b of document.querySelectorAll('.ambito .seg')) {
      b.setAttribute('aria-pressed', String(b.dataset.ambito === app.ambito));
      b.disabled = b.dataset.ambito === 'frase' && !frase();
    }
    $('ambito-voz').textContent = vozAtual();
    $('ambito-dica').textContent = app.ambito === 'cena' ? 'Vale para todas as vozes e frases que não tenham ajuste próprio.'
      : app.ambito === 'voz' ? `Vale para todas as frases da voz ${vozAtual()}, por cima da cena.` : 'Vale só para a frase escolhida, por cima da voz e da cena.';
    caixa.replaceChildren(...CARACT.map(c => linhaCaract(c, r, aj)));
    efeitos.replaceChildren(...EFEITOS.map(e => linhaEfeito(e, r)));
    $('cena-so').hidden = app.ambito !== 'cena';
    const cor = (aj && aj.cor) || { modo: 'voz', unica: '#f3ecdf' };
    $('cor-modo').value = cor.modo; $('cor-unica').value = cor.unica || '#f3ecdf'; $('cor-unica-l').hidden = cor.modo !== 'unica';
    $('proporcao').value = (aj && aj.proporcao) || 'video';
    $('proporcao').options[0].textContent = app.video.wh ? `Do vídeo (${app.video.wh[0]}×${app.video.wh[1]})` : 'Do vídeo (sem vídeo: 4:5)';
  }

  for (const b of document.querySelectorAll('.ambito .seg')) b.addEventListener('click', () => { app.ambito = b.dataset.ambito; desenhar(); });
  const corAtual = () => ({ modo: $('cor-modo').value, unica: $('cor-unica').value });
  $('cor-modo').addEventListener('change', () => guardar({ ...(app.dialogo.ajustes || {}), cor: corAtual() }, $('cor-modo').value === 'unica' ? 'uma só cor' : 'cor por voz e emoção'));
  $('cor-unica').addEventListener('input', () => app.preverCor(corAtual()));
  $('cor-unica').addEventListener('change', () => guardar({ ...(app.dialogo.ajustes || {}), cor: corAtual() }, `cor única ${$('cor-unica').value}`));
  $('proporcao').addEventListener('change', () => guardar({ ...(app.dialogo.ajustes || {}), proporcao: $('proporcao').value }, `proporção ${$('proporcao').selectedOptions[0].textContent}`));

  app.ouvir((tipo) => { if (tipo === 'dialogo' || tipo === 'sel' || tipo === 'passo') desenhar(); });
}
export { ORIGEM };
