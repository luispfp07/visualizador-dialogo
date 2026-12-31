// Passos Corrigir e Ajustar · a prova: a transcrição lida como texto corrido, com as dúvidas circuladas a vermelho.
// Em Corrigir, a frase escolhida abre os controlos de correção (os mesmos da demo v40).
// Em Ajustar, escolher uma frase diz a que frase e a que voz se aplicam os sliders.
import * as C from '../correcoes.js';
import { criarFormas, vestir } from '../forma.js';

const $ = id => document.getElementById(id);
const EMO = { neutro: 'neutro', alegria: 'alegria', tristeza: 'tristeza', raiva: 'raiva', medo: 'medo', surpresa: 'surpresa', nojo: 'nojo' };
// cor de cada voz pela posição (xadrez da demo): A laranja, B lilás, C menta, D menta, E menta, F lilás, G laranja, H lilás, I laranja
const FAMILIA = { A: 'laranja', B: 'lilas', C: 'menta', D: 'menta', E: 'menta', F: 'lilas', G: 'laranja', H: 'lilas', I: 'laranja' };
export const corRotulo = v => `var(--cor-voz-${FAMILIA[v] || 'laranja'}-rotulo)`;
const VOZES = 'ABCDEFGHI'.split('');
const seg = t => t.toFixed(1).replace('.', ',');

function el(tag, attrs = {}, ...filhos) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v == null || v === false) continue;
    if (k === 'class') e.className = v; else if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else e.setAttribute(k, v === true ? '' : v);
  }
  e.append(...filhos.filter(x => x != null));
  return e;
}
const icone = id => { const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); s.setAttribute('aria-hidden', 'true'); const u = document.createElementNS('http://www.w3.org/2000/svg', 'use'); u.setAttribute('href', '#' + id); s.append(u); return s; };

export function iniciarProva(app) {
  const ol = $('frases');
  let filtro = 'todas', palavraAberta = null; // {id, i}
  let procura = ''; const plano = s => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase(); // procurar sem ligar a acentos
  let aReescrever = false; // a frase aberta está em modo de reescrita
  let emEdicao = null; // {id, i, fechar} da palavra que se está a escrever
  let tempoAberto = false; // o "Tempo" da frase fica aberto entre alterações

  // cada frase escreve-se com a forma com que foi dita; a que está aberta para corrigir fica em letra simples
  const formas = criarFormas(ids => { for (const id of ids) { const li = guardadas.get(id)?.li, f = app.dialogo?.frases.find(x => x.id === id); if (li && f) darForma(li, f); } });
  function darForma(li, f) { const fs = formas.de(f.id); li.querySelectorAll('.pal').forEach((p, i) => vestir(p, f.palavras[i].texto, fs && fs[i])); }
  let formasDe = null;
  function pedirFormas() {
    const d = app.dialogo; if (!d || d === formasDe || app.ocupado || app.passo !== 'corrigir' && app.passo !== 'ajustar') return;
    formasDe = d; formas.refazer(d, app.sel || app.motor.fraseEm(app.t));
  }

  const misturaTxt = f => {
    const m = Object.entries(f.emocao_mistura || {}).filter(([k]) => k !== f.emocao && EMO[k]);
    return (EMO[f.emocao] || 'neutro') + (m.length ? ` + ${EMO[m[0][0]]} ${Math.round(m[0][1] * 100)}%` : '');
  };

  function desenhar() {
    const d = app.dialogo; if (!d) return;
    const duv = C.duvidas(d);
    const porFrase = new Map();
    for (const x of duv) { if (!porFrase.has(x.idFrase)) porFrase.set(x.idFrase, []); porFrase.get(x.idFrase).push(x); }
    $('n-duvidas').textContent = String(duv.length);
    $('titulo-prova').textContent = app.passo === 'ajustar' ? 'Ajustar a expressividade' : 'Corrigir o texto da cena';
    $('dica-prova').textContent = app.passo === 'ajustar'
      ? 'Escolhe uma frase para ajustar só essa frase ou a voz dela.'
      : duv.length && /escrita à mão/.test((d.origem || {}).analise) ? 'Nesta cena de exemplo os valores foram escritos à mão. A vermelho está o que a análise deixaria por confirmar.' : duv.length ? 'A análise não tem a certeza do que está a vermelho. Ouve, corrige ou confirma.' : 'Não há dúvidas por rever nesta cena.';
    $('revisao').hidden = app.passo === 'ajustar' || !duv.length;
    $('seguir').textContent = app.passo === 'ajustar' ? 'Continuar para exportar' : 'Continuar para ajustar';
    let frases = filtro === 'duvidas' ? d.frases.filter(f => porFrase.has(f.id) || f.id === app.sel) : d.frases; // a frase aberta não foge ao ser confirmada
    const q = plano(procura.trim());
    if (q) { frases = frases.filter(f => plano(f.palavras.map(w => w.texto).join(' ')).includes(q)); $('dica-prova').textContent = frases.length === 1 ? '1 frase encontrada.' : `${frases.length} frases encontradas.`; }
    $('substituir').hidden = !q || app.passo !== 'corrigir' || !frases.length; $('nova-frase').hidden = app.passo !== 'corrigir' || !!q || filtro === 'duvidas';
    const vs = vozesDe(d), nv = $('nova-voz'), antes = nv.value; nv.replaceChildren(...vs.map(v => el('option', { value: v }, 'Voz ' + v))); nv.value = vs.includes(antes) ? antes : vs[0];
    const ae = document.activeElement, focoEm = ae && ol.contains(ae) ? { id: ae.id, rot: ae.getAttribute('aria-label') || (ae.tagName === 'BUTTON' ? ae.textContent : '') } : null;
    por(frases.map(f => linhaGuardada(f, porFrase.get(f.id) || [])));
    for (const x of ol.querySelectorAll('.achada')) x.classList.remove('achada');
    if (q) for (const x of ol.querySelectorAll('.pal')) if (plano(x.textContent).includes(q)) x.classList.add('achada');
    if (focoEm && !ae.isConnected) { // depois de uma correção, o foco fica no mesmo controlo, ou na frase
      const li = ol.querySelector('.frase.sel'), alvo = (focoEm.id && $(focoEm.id)) || (li && focoEm.rot && [...li.querySelectorAll('button,input')].find(b => (b.getAttribute('aria-label') || b.textContent) === focoEm.rot)) || li;
      if (alvo) alvo.focus({ preventScroll: true });
    }
    if (!frases.length) ol.append(el('li', { class: 'nota' }, q ? `Nenhuma frase tem “${procura.trim()}”.` : filtro === 'duvidas' ? 'Está tudo revisto. Volta a “Todas as frases” ou continua para ajustar.' : 'A cena não tem frases. Escreve a primeira aqui em baixo.'));
    marcarAgora();
    rodar();
    pedirFormas();
  }
  // Uma linha só se refaz se a frase mudou. A escolhida refaz-se sempre: os controlos dela usam o diálogo atual.
  let guardadas = new Map();
  function linhaGuardada(f, ds) {
    if (f.id === app.sel) { guardadas.delete(f.id); return linha(f, ds); }
    const chave = JSON.stringify([f, ds.map(x => [x.tipo, x.iPal]), idioma()]);
    const g = guardadas.get(f.id); if (g && g.chave === chave) return g.li;
    const li = linha(f, ds); darForma(li, f); guardadas.set(f.id, { chave, li }); return li;
  }
  // põe as linhas por ordem, mexendo só nas que mudaram de sítio
  function por(lis) {
    const quero = new Set(lis); for (const x of [...ol.children]) if (!quero.has(x)) x.remove();
    let aqui = ol.firstElementChild;
    for (const li of lis) { if (li === aqui) aqui = aqui.nextElementSibling; else ol.insertBefore(li, aqui); }
  }
  // só uma frase entra no Tab (a escolhida, a do tempo atual ou a primeira); as setas andam entre elas
  function rodar() {
    const lis = [...ol.querySelectorAll('.frase')]; if (!lis.length) return;
    const alvo = lis.find(li => li.dataset.id === app.sel) || ol.querySelector('.frase.agora') || lis[0];
    for (const li of lis) li.tabIndex = li === alvo ? 0 : -1;
  }

  const vozesDe = d => [...new Set([...d.frases.map(x => x.voz), ...VOZES.slice(0, Math.min(9, new Set(d.frases.map(x => x.voz)).size + 1))])].sort();
  function linha(f, duvidasF) {
    const sel = f.id === app.sel, corrigir = app.passo === 'corrigir';
    const dPal = new Set(duvidasF.filter(x => x.tipo === 'palavra').map(x => x.iPal));
    const dEmo = duvidasF.some(x => x.tipo === 'emocao');
    const txt = el('span', { class: 'txt', lang: idioma() });
    f.palavras.forEach((w, i) => {
      if (i) txt.append(' ');
      txt.append(el('span', { class: 'pal' + (dPal.has(i) ? ' duvida' : '') + (w.momento ? ' momento' : ''), 'data-i': i, tabindex: sel && corrigir ? '0' : null,
        title: dPal.has(i) ? `A análise não tem a certeza desta palavra (${Math.round(w.medidas.confianca_transcricao * 100)}%)` : null }, w.texto));
    });
    const mg = el('span', { class: 'mg' });
    if (dPal.size) mg.append(el('span', { class: 'q' }, 'palavra?'));
    if (dEmo) mg.append(el('span', { class: 'q' }, 'emoção?'));
    mg.append(misturaTxt(f) + (f.momento ? (f.momento_tipo === 'calmo' ? ' · momento calmo' : ' · momento forte') : ''));
    const li = el('li', { class: 'frase' + (sel ? ' sel' : ''), tabindex: '-1', 'data-id': f.id, 'aria-current': sel ? 'true' : null, style: `--cor-fala:${corRotulo(f.voz)}` },
      el('span', { class: 't' }, seg(f.inicio), el('span', { class: 'so-leitores' }, ' s,')),
      el('span', { class: 'quem' }, el('span', { class: 'so-leitores' }, 'voz '), f.voz),
      txt, mg);
    if (sel && corrigir) li.append(controlos(f, duvidasF));
    if (sel && corrigir && palavraAberta && palavraAberta.id === f.id) { const bp = barraPalavra(f, palavraAberta.i); if (bp) li.insertBefore(bp, li.querySelector('.edicao')); }
    return li;
  }

  // cartão da frase aberta: quem e como (voz, emoção), momento, ações, e o tempo (fechado por defeito)
  function rever(f, ds) {
    const d = app.dialogo;
    return el('div', { class: 'rever', role: 'group', 'aria-label': 'Dúvidas desta frase' }, ...ds.map(x => {
      const pal = x.tipo === 'palavra', w = pal ? f.palavras[x.iPal] : null;
      return el('div', { class: 'duvida-item' },
        el('span', {}, pal ? 'Ouve-se “' : 'A emoção é ', el('b', {}, pal ? w.texto : EMO[f.emocao] || 'neutro'), pal ? '”?' : '?'),
        pal ? el('button', { type: 'button', class: 'ficha', onclick: () => app.tocarTroco(w.inicio - 0.35, w.fim + 0.25) }, icone('i-ouvir'), 'Ouvir') : null,
        el('button', { type: 'button', class: 'ficha', 'data-confirmar': '', onclick: () => app.alterar(pal ? C.confirmarPalavra(d, f.id, x.iPal) : C.confirmarEmocao(d, f.id), pal ? `“${w.texto}” confirmada` : 'emoção confirmada') }, icone('i-certo'), 'Está certo'));
    }));
  }
  function controlos(f, ds) {
    const d = app.dialogo, idx = d.frases.findIndex(x => x.id === f.id);
    const vozes = vozesDe(d);
    const voz = el('select', { class: 'ficha', id: 'f-voz', onchange: e => app.alterar(C.mudarVoz(d, f.id, e.target.value), `frase das ${seg(f.inicio)} s passou para a voz ${e.target.value}`) },
      ...vozes.map(v => el('option', { value: v, selected: v === f.voz }, 'Voz ' + v)));
    const seg2 = Object.keys(f.emocao_mistura || {}).find(k => k !== f.emocao && EMO[k]) || '';
    const peso = seg2 ? f.emocao_mistura[seg2] : 0.3;
    const emo = el('select', { class: 'ficha', id: 'f-emocao', onchange: e => app.alterar(C.mudarEmocao(d, f.id, e.target.value, seg2, peso), `emoção da frase das ${seg(f.inicio)} s: ${e.target.value}`) },
      ...C.EMOCOES.map(k => el('option', { value: k, selected: k === f.emocao }, EMO[k])));
    const mis = el('select', { class: 'ficha', id: 'f-mistura', 'aria-label': 'Segunda emoção, em mistura', onchange: e => app.alterar(C.mudarEmocao(d, f.id, f.emocao, e.target.value || null, peso), `mistura da frase das ${seg(f.inicio)} s`) },
      el('option', { value: '' }, 'Sem mistura'), ...C.EMOCOES.filter(k => k !== f.emocao).map(k => el('option', { value: k, selected: k === seg2 }, '+ ' + EMO[k])));
    const emocao = [emo, mis];
    if (seg2) {
      const lab = el('span', { 'aria-hidden': 'true' }, Math.round(peso * 100) + '%');
      const r = el('input', { type: 'range', min: '10', max: '50', step: '5', value: String(Math.round(peso * 100)), 'aria-label': `Peso de ${EMO[seg2]} na mistura`, 'aria-valuetext': Math.round(peso * 100) + '%',
        oninput: e => { lab.textContent = e.target.value + '%'; e.target.setAttribute('aria-valuetext', e.target.value + '%'); }, onchange: e => app.alterar(C.mudarEmocao(d, f.id, f.emocao, seg2, +e.target.value / 100), `peso de ${EMO[seg2]}: ${e.target.value}%`) });
      emocao.push(el('span', { class: 'ficha-peso' }, r, lab));
    }
    const fila1 = el('div', { class: 'fila' },
      el('label', { class: 'par', for: 'f-voz' }, el('span', {}, 'Quem diz'), voz),
      el('span', { class: 'par' }, el('label', { for: 'f-emocao' }, 'Emoção'), ...emocao));
    const estado = !f.momento ? null : f.momento_tipo === 'calmo' ? 'calmo' : 'forte';
    const opMomento = (valor, txt, dica) => el('button', { type: 'button', class: 'seg', 'aria-pressed': String(estado === valor), title: dica,
      onclick: () => { if (estado !== valor) app.alterar(C.marcarMomento(d, f.id, valor), valor ? `momento ${valor}` : 'momento tirado'); } }, txt);
    const fila2 = el('div', { class: 'fila' },
      el('span', { class: 'par' }, el('span', { id: 'f-momento' }, 'Momento'),
        el('span', { class: 'escolha', role: 'group', 'aria-labelledby': 'f-momento' },
          opMomento(null, 'Nenhum'), opMomento('forte', 'Forte', 'Enche o ecrã'), opMomento('calmo', 'Calmo', 'Pequeno e leve'))));
    const acoes = [el('button', { type: 'button', class: 'ficha', title: 'Ouvir a frase (O)', onclick: () => ouvir(f) }, icone('i-ouvir'), 'Ouvir a frase')];
    acoes.push(el('button', { type: 'button', class: 'ficha', 'aria-expanded': String(aReescrever), onclick: () => { aReescrever = !aReescrever; desenhar(); const c = $('f-texto'); if (c) { c.focus(); c.select(); } } }, 'Reescrever a frase'));
    if (idx > 0) acoes.push(el('button', { type: 'button', class: 'ficha', onclick: () => app.alterar(C.juntarComAnterior(d, f.id), `frase das ${seg(f.inicio)} s juntada à anterior`) }, icone('i-juntar'), 'Juntar à frase anterior'));
    acoes.push(el('button', { type: 'button', class: 'ficha', onclick: () => app.alterar(C.apagarFrase(d, f.id), `frase das ${seg(f.inicio)} s apagada`) }, icone('i-apagar'), 'Apagar a frase'));
    const fila3 = el('div', { class: 'fila' }, ...acoes);
    const det = el('details', { open: tempoAberto || null, ontoggle: e => { tempoAberto = e.target.open; } },
      el('summary', {}, 'Tempo', el('b', {}, `${seg(f.inicio)} a ${seg(f.fim)} s`)), tempos(f));
    return el('div', { class: 'edicao' }, aReescrever ? reescrita(f) : null, ds.length ? rever(f, ds) : null, fila1, fila2, fila3, det);
  }

  function reescrita(f) {
    const antigo = f.palavras.map(w => w.texto).join(' '), sair = () => { aReescrever = false; desenhar(); ol.querySelector('.frase.sel')?.focus(); };
    const c = el('textarea', { id: 'f-texto', rows: '2', lang: idioma(), 'aria-label': 'Texto da frase', 'aria-describedby': 'f-texto-dica' }); c.value = antigo;
    const guardar = () => { const t = c.value.replace(/\s+/g, ' ').trim(); aReescrever = false; if (t && t !== antigo) { app.alterar(C.reescreverFrase(app.dialogo, f.id, t), 'frase reescrita'); ol.querySelector('.frase.sel')?.focus(); } else sair(); };
    c.addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); guardar(); } if (e.key === 'Escape') { e.preventDefault(); sair(); } });
    return el('div', { class: 'reescrita' }, c, el('div', { class: 'fila' }, el('button', { type: 'button', class: 'ficha', onclick: guardar }, 'Guardar a frase'), el('button', { type: 'button', class: 'botao-texto', onclick: sair }, 'Cancelar')),
      el('p', { class: 'nota', id: 'f-texto-dica' }, 'As palavras que não mudares ficam com o tempo e a força que têm.'));
  }

  const ouvir = f => app.tocarTroco(f.inicio - 0.2, f.fim + 0.3);
  // início e fim da frase: ±0,05 s, escrever o valor, ou marcar no tempo atual da pré-visualização
  function tempos(f) {
    const d = app.dialogo;
    const mudar = (ini, fim, msg) => app.alterar(C.ajustarTempo(d, f.id, ini, fim), msg);
    const campo = (rotulo, qual) => {
      const v = qual === 'inicio' ? f.inicio : f.fim;
      const pôr = x => qual === 'inicio' ? mudar(x, f.fim, `início da frase: ${seg(x)} s`) : mudar(f.inicio, x, `fim da frase: ${seg(x)} s`);
      const inp = el('input', { type: 'text', inputmode: 'decimal', autocomplete: 'off', spellcheck: 'false', value: v.toFixed(2).replace('.', ','), 'aria-label': `${rotulo} da frase, em segundos`,
        onchange: e => { const x = parseFloat(e.target.value.replace(',', '.')); if (isFinite(x) && x >= 0) pôr(x); else e.target.value = v.toFixed(2).replace('.', ','); } });
      return el('span', { class: 'tempo-frase', role: 'group', 'aria-label': rotulo },
        el('span', { class: 'rotulo' }, rotulo),
        el('button', { type: 'button', class: 'ficha mini', 'aria-label': `${rotulo} 0,05 s mais cedo`, onclick: () => pôr(Math.max(0, v - 0.05)) }, '−'),
        inp,
        el('button', { type: 'button', class: 'ficha mini', 'aria-label': `${rotulo} 0,05 s mais tarde`, onclick: () => pôr(v + 0.05) }, '+'),
        el('button', { type: 'button', class: 'ficha', 'aria-label': `${rotulo} no tempo atual da pré-visualização`, onclick: () => pôr(app.t) }, 'Usar o tempo atual'));
    };
    const mover = dx => mudar(f.inicio + dx, f.fim + dx, `frase movida ${dx > 0 ? '+' : '−'}0,05 s`);
    const mv = el('span', { class: 'tempo-frase', role: 'group', 'aria-label': 'Mover a frase inteira' },
      el('span', { class: 'rotulo' }, 'Mover'),
      el('button', { type: 'button', class: 'ficha mini', 'aria-label': 'Mover a frase 0,05 s mais cedo', onclick: () => mover(-0.05) }, '−'),
      el('button', { type: 'button', class: 'ficha mini', 'aria-label': 'Mover a frase 0,05 s mais tarde', onclick: () => mover(0.05) }, '+'));
    return el('span', { class: 'tempos' }, campo('Início', 'inicio'), campo('Fim', 'fim'), mv);
  }

  function barraPalavra(f, i) {
    const d = app.dialogo, w = f.palavras[i]; if (!w) return null;
    const b = (id, txt, fn) => el('button', { type: 'button', class: 'ficha', onmousedown: e => e.preventDefault(), onclick: () => { palavraAberta = null; fn(); } }, icone(id), txt);
    const itens = [];
    if (i > 0) itens.push(b('i-cortar', 'Nova frase a partir daqui', () => app.alterar(C.cortarFrase(d, f.id, i), `frase cortada antes de “${w.texto}”`)));
    itens.push(b('i-momento', 'Momento forte só nesta palavra', () => app.alterar(C.momentoNaPalavra(d, f.id, i, 'forte'), `“${w.texto}” passou a momento forte`)));
    itens.push(b('i-momento', 'Momento calmo só nesta palavra', () => app.alterar(C.momentoNaPalavra(d, f.id, i, 'calmo'), `“${w.texto}” passou a momento calmo`)));
    itens.push(b('i-apagar', 'Apagar palavra', () => app.alterar(C.apagarPalavra(d, f.id, i), `“${w.texto}” apagada`)));
    return el('div', { class: 'barra-palavra', role: 'group', 'aria-label': `Ações para a palavra ${w.texto}` }, ...itens);
  }

  function fecharBarra() { palavraAberta = null; const b = ol.querySelector('.barra-palavra'); if (b) b.remove(); }

  function escolher(id, focar = true) {
    if (app.sel === id) return;
    app.sel = id; palavraAberta = null; aReescrever = false; desenhar(); app.avisar('sel', id);
    const f = app.dialogo.frases.find(x => x.id === id);
    if (f && !app.aTocar) app.irPara(f.fim, true);
    const li = ol.querySelector(`[data-id="${id}"]`);
    if (li) { if (focar || !matchMedia('(max-width:900px)').matches) li.scrollIntoView({ block: 'nearest' }); if (focar) li.focus({ preventScroll: true }); }
  }

  function editarPalavra(span, f, i) {
    palavraAberta = { id: f.id, i };
    const antigo = f.palavras[i].texto;
    const li = span.closest('.frase');
    const velha = li.querySelector('.barra-palavra'); if (velha) velha.remove();
    const bp = barraPalavra(f, i); li.insertBefore(bp, li.querySelector('.edicao'));
    try { span.contentEditable = 'plaintext-only'; } catch { span.contentEditable = 'true'; }
    if (!span.isContentEditable) span.contentEditable = 'true';
    span.spellcheck = false; span.focus();
    const r = document.createRange(); r.selectNodeContents(span); const s = getSelection(); s.removeAllRanges(); s.addRange(r);
    let feito = false;
    const fechar = guardar => {
      if (feito) return; feito = true; emEdicao = null; span.contentEditable = 'false';
      const novo = span.textContent.replace(/\s+/g, ' ').trim();
      const agora = app.dialogo.frases.find(x => x.id === f.id);
      if (!agora || !agora.palavras[i] || agora.palavras[i].texto !== antigo) return; // a frase mudou entretanto
      if (guardar && novo && novo !== antigo) app.alterar(C.reescreverPalavra(app.dialogo, f.id, i, novo), `“${antigo}” corrigido para “${novo}”`);
      else span.textContent = antigo;
    };
    emEdicao = { id: f.id, i, fechar };
    span.addEventListener('keydown', e => {
      if (e.key === 'Tab') { // guarda e passa à palavra do lado; na ponta, à frase do lado
        const antes = f.palavras.length, viz = e.shiftKey ? -1 : 1, fs = app.dialogo.frases, k = fs.findIndex(x => x.id === f.id); fechar(true);
        const g = app.dialogo.frases.find(x => x.id === f.id), j = viz > 0 ? i + 1 + g.palavras.length - antes : i - 1;
        if (j >= 0 && j < g.palavras.length) { e.preventDefault(); abrirPalavra(f.id, j); }
        else if (fs[k + viz] && ol.querySelector(`[data-id="${fs[k + viz].id}"]`)) { e.preventDefault(); const h = fs[k + viz]; escolher(h.id); abrirPalavra(h.id, viz > 0 ? 0 : h.palavras.length - 1); }
        else { fecharBarra(); ol.querySelector('.frase.sel')?.focus(); }
      }
      if (e.key === 'Enter') { e.preventDefault(); fechar(true); fecharBarra(); (ol.querySelector('.frase.sel') || li).focus(); }
      if (e.key === 'Escape') { e.preventDefault(); fechar(false); fecharBarra(); (ol.querySelector('.frase.sel') || li).focus(); }
      e.stopPropagation();
    });
    // se o foco sai por causa de um clique num controlo da lista, guarda-se só depois do clique:
    // guardar redesenha a lista, e o botão desaparecia antes de receber o clique
    span.addEventListener('blur', () => {
      const alvo = carregado; if (!alvo || !ol.contains(alvo)) return fechar(true);
      if (alvo.tagName === 'SELECT') { for (const t of ['change', 'blur']) alvo.addEventListener(t, () => setTimeout(() => fechar(true)), { once: true }); return; }
      addEventListener('pointerup', () => setTimeout(() => fechar(true), 30), { once: true });
    }, { once: true });
  }
  function abrirPalavra(id, i) {
    const s = ol.querySelector(`.frase[data-id="${id}"] .pal[data-i="${i}"]`); if (s) { s.scrollIntoView({ block: 'nearest' }); editarPalavra(s, app.dialogo.frases.find(x => x.id === id), i); }
  }
  // clicar noutra palavra ou noutra frase enquanto se escreve: guarda e faz logo o que se pediu
  let carregado = null, saltarClique = false;
  addEventListener('pointerup', () => { setTimeout(() => { carregado = null; saltarClique = false; }, 40); });
  ol.addEventListener('pointerdown', e => { carregado = e.target; });
  ol.addEventListener('mousedown', e => {
    if (!emEdicao || e.button || e.target.closest('.edicao, .barra-palavra') || e.target.isContentEditable) return;
    const li = e.target.closest('.frase'), pal = e.target.closest('.pal'); if (!li) return;
    const id = li.dataset.id, { id: idA, i: iA, fechar } = emEdicao, antes = app.dialogo.frases.find(x => x.id === idA).palavras.length;
    e.preventDefault(); saltarClique = true; fechar(true); fecharBarra();
    if (id !== idA) { escolher(id); return; }
    if (pal) { const j = +pal.dataset.i, depois = app.dialogo.frases.find(x => x.id === idA).palavras.length; abrirPalavra(id, j > iA ? j + depois - antes : j); }
  });

  ol.addEventListener('click', e => {
    if (saltarClique) return;
    const li = e.target.closest('.frase'); if (!li) return;
    if (e.target.closest('.edicao, .barra-palavra')) return;
    if (palavraAberta && !e.target.closest('.pal')) fecharBarra();
    const id = li.dataset.id, f = app.dialogo.frases.find(x => x.id === id);
    const pal = e.target.closest('.pal');
    if (app.passo === 'corrigir' && app.sel === id && pal && !pal.isContentEditable) { editarPalavra(pal, f, +pal.dataset.i); return; }
    escolher(id); // o primeiro clique escolhe a frase; o segundo, numa palavra, abre-a para correção
  });
  ol.addEventListener('keydown', e => {
    if (e.key === 'Escape' && palavraAberta) { e.preventDefault(); const li0 = ol.querySelector('.frase.sel'); fecharBarra(); if (li0) li0.focus(); return; }
    const pal = e.target.closest('.pal[tabindex]');
    if (pal && !pal.isContentEditable && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); const li2 = pal.closest('.frase'); editarPalavra(pal, app.dialogo.frases.find(x => x.id === li2.dataset.id), +pal.dataset.i); return; }
    const li = e.target.closest('.frase'); if (!li || e.target !== li) return;
    const irmaos = [...ol.querySelectorAll('.frase')], i = irmaos.indexOf(li);
    if (e.key === 'ArrowDown' && irmaos[i + 1]) { e.preventDefault(); escolher(irmaos[i + 1].dataset.id); }
    if (e.key === 'ArrowUp' && irmaos[i - 1]) { e.preventDefault(); escolher(irmaos[i - 1].dataset.id); }
    if (e.key === 'Enter') { e.preventDefault(); if (app.sel !== li.dataset.id) escolher(li.dataset.id); else if (app.passo === 'corrigir') { const p = li.querySelector('.pal'); if (p) editarPalavra(p, app.dialogo.frases.find(x => x.id === li.dataset.id), 0); } }
  });

  for (const [id, valor] of [['ver-todas', 'todas'], ['ver-duvidas', 'duvidas']]) {
    $(id).addEventListener('click', () => {
      filtro = valor; $('ver-todas').setAttribute('aria-pressed', String(valor === 'todas')); $('ver-duvidas').setAttribute('aria-pressed', String(valor === 'duvidas')); desenhar();
    });
  }

  // ---------- rever as dúvidas de seguida ----------
  function proxima() {
    const d = app.dialogo, com = new Set(C.duvidas(d).map(x => x.idFrase)); if (!com.size) { app.mensagem('Não há dúvidas por rever'); return; }
    const i = d.frases.findIndex(f => f.id === app.sel), ordem = [...d.frases.slice(i + 1), ...d.frases.slice(0, i + 1)], f = ordem.find(x => com.has(x.id));
    if (f.id !== app.sel) { if (procura) { procura = $('procurar').value = ''; app.sel = null; } escolher(f.id); }
    const li = ol.querySelector(`[data-id="${f.id}"]`); if (li) li.scrollIntoView({ block: 'center' });
    ouvir(f);
  }
  $('proxima-duvida').addEventListener('click', proxima);
  let tProcura = 0;
  $('procurar').addEventListener('input', e => { procura = e.target.value; palavraAberta = null; clearTimeout(tProcura); tProcura = setTimeout(desenhar, 60); });
  $('procurar').addEventListener('keydown', e => { if (e.key === 'Escape') { e.target.value = procura = ''; desenhar(); } });
  $('substituir').addEventListener('submit', e => {
    e.preventDefault(); const por = $('substituir-por').value.trim(); if (!por) { $('substituir-por').focus(); return; }
    const r = C.substituir(app.dialogo, procura, por);
    if (!r.n) { app.mensagem(`“${procura.trim()}” não está inteiro numa só palavra: corrige na própria frase`); return; }
    const p0 = procura.trim(); procura = $('procurar').value = $('substituir-por').value = ''; app.alterar(r.d, `“${p0}” trocado por “${por}” em ${r.n} ${r.n === 1 ? 'palavra' : 'palavras'}`); $('procurar').focus();
  });
  $('nova-frase').addEventListener('submit', e => {
    e.preventDefault(); const inp = $('nova-texto'), r = C.novaFrase(app.dialogo, app.t, $('nova-voz').value, inp.value); if (!r.id) { inp.focus(); return; }
    inp.value = ''; app.alterar(r.d, `frase nova aos ${seg(app.t)} s`); escolher(r.id);
  });
  setInterval(() => { if (app.passo === 'corrigir' && app.dialogo) { const x = `Juntar aos ${seg(app.t)} s`; if ($('nova-ir').textContent !== x) $('nova-ir').textContent = x; } }, 200);

  function marcarAgora(id = app.motor.fraseEm(app.t)) {
    for (const li of ol.querySelectorAll('.frase.agora')) li.classList.remove('agora');
    if (id) {
      const li = ol.querySelector(`[data-id="${id}"]`);
      if (li) {
        li.classList.add('agora');
        // a tocar, a lista acompanha a frase que se ouve (se não estiveres a escrever)
        if (app.aTocar && !ol.querySelector('[contenteditable="true"],[contenteditable="plaintext-only"]')) li.scrollIntoView({ block: 'nearest' });
      }
    }
    if (!app.sel) rodar();
  }
  const idioma = () => { const o = app.dialogo && app.dialogo.origem; return (o && o.idioma) || app.dialogo.idioma || null; };
  $('seguir').addEventListener('click', () => app.irPasso(app.passo === 'ajustar' ? 'exportar' : 'ajustar'));
  app.ouvir((tipo, dado) => {
    if (tipo === 'aberto') { guardadas.clear(); filtro = 'todas'; procura = $('procurar').value = ''; $('ver-todas').setAttribute('aria-pressed', 'true'); $('ver-duvidas').setAttribute('aria-pressed', 'false'); desenhar(); $('ecra-prova').scrollTop = 0; }
    if (tipo === 'escolher') escolher(dado);
    if (tipo === 'saltar') { const fs = app.dialogo.frases, i = fs.findIndex(f => f.id === (app.sel || app.motor.fraseEm(app.t))), g = fs[Math.max(0, Math.min(fs.length - 1, i + dado))]; if (g) escolher(g.id, false); }
    if (tipo === 'tecla' && (app.passo === 'corrigir' || app.passo === 'ajustar')) {
      const f = app.dialogo.frases.find(x => x.id === app.sel);
      if (dado === 'o' && f) ouvir(f);
      if ((dado === 'arrowdown' || dado === 'arrowup') && app.passo === 'ajustar' && !/^(INPUT|SELECT)$/.test(document.activeElement.tagName) && !ol.contains(document.activeElement)) app.avisar('saltar', dado === 'arrowdown' ? 1 : -1);
      if (dado === 'n' && app.passo === 'corrigir') proxima();
      if (dado === 'c' && f && app.passo === 'corrigir') { const b = ol.querySelector('.frase.sel [data-confirmar]'); if (b) b.click(); }
    }
    if (tipo === 'dialogo') { if (app.sel && !app.dialogo.frases.some(f => f.id === app.sel)) app.sel = null; desenhar(); }
    if (tipo === 'passo' && (dado === 'corrigir' || dado === 'ajustar')) desenhar();
    if (tipo === 'agora') marcarAgora(dado);
  });
}
