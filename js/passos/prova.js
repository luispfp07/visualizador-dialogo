// Passos Corrigir e Ajustar · a prova: a transcrição lida como texto corrido, com as dúvidas circuladas a vermelho.
// Em Corrigir, a frase escolhida abre os controlos de correção (os mesmos da demo v40).
// Em Ajustar, escolher uma frase diz a que frase e a que voz se aplicam os sliders.
import * as C from '../correcoes.js';

const $ = id => document.getElementById(id);
const EMO = { neutro: 'neutro', alegria: 'alegria', tristeza: 'tristeza', raiva: 'raiva', medo: 'medo', surpresa: 'surpresa', nojo: 'nojo' };
// cor de cada voz pela posição (xadrez da demo): A laranja, B lilás, C menta, D menta, E menta, F lilás, G laranja, H lilás, I laranja
const FAMILIA = { A: 'laranja', B: 'lilas', C: 'menta', D: 'menta', E: 'menta', F: 'lilas', G: 'laranja', H: 'lilas', I: 'laranja' };
const corRotulo = v => `var(--cor-voz-${FAMILIA[v] || 'laranja'}-rotulo)`;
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
  let tempoAberto = false; // o "Tempo" da frase fica aberto entre alterações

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
      : duv.length ? 'As palavras e emoções de que a análise duvida estão circuladas a vermelho.' : 'A análise não deixou dúvidas nesta cena.';
    $('seguir').textContent = app.passo === 'ajustar' ? 'Continuar para exportar' : 'Continuar para ajustar';
    const frases = filtro === 'duvidas' ? d.frases.filter(f => porFrase.has(f.id)) : d.frases;
    ol.replaceChildren(...frases.map(f => linha(f, porFrase.get(f.id) || [])));
    if (!frases.length) ol.append(el('li', { class: 'nota' }, 'Não há dúvidas por rever nesta cena.'));
    marcarAgora();
    rodar();
  }
  // só uma frase entra no Tab (a escolhida, a do tempo atual ou a primeira); as setas andam entre elas
  function rodar() {
    const lis = [...ol.querySelectorAll('.frase')]; if (!lis.length) return;
    const alvo = lis.find(li => li.dataset.id === app.sel) || ol.querySelector('.frase.agora') || lis[0];
    for (const li of lis) li.tabIndex = li === alvo ? 0 : -1;
  }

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
    const li = el('li', { class: 'frase' + (sel ? ' sel' : ''), tabindex: '-1', 'data-id': f.id, 'aria-current': sel ? 'true' : null },
      el('span', { class: 't' }, seg(f.inicio), el('span', { class: 'so-leitores' }, ' s,')),
      el('span', { class: 'quem' }, el('i', { style: `background:${corRotulo(f.voz)}` }), el('span', { class: 'so-leitores' }, 'voz '), f.voz),
      txt, mg);
    if (sel && corrigir) li.append(controlos(f));
    if (sel && corrigir && palavraAberta && palavraAberta.id === f.id) { const bp = barraPalavra(f, palavraAberta.i); if (bp) { li.append(bp); requestAnimationFrame(() => posicionar(bp, li.querySelector(`.pal[data-i="${palavraAberta && palavraAberta.i}"]`))); } }
    return li;
  }

  // cartão da frase aberta: quem e como (voz, emoção), momento, ações, e o tempo (fechado por defeito)
  function controlos(f) {
    const d = app.dialogo, idx = d.frases.findIndex(x => x.id === f.id);
    const vozes = [...new Set([...d.frases.map(x => x.voz), ...VOZES.slice(0, Math.min(9, new Set(d.frases.map(x => x.voz)).size + 1))])].sort();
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
    const acoes = [el('button', { type: 'button', class: 'ficha', onclick: () => { app.irPara(Math.max(0, f.inicio - 0.3)); app.tocar(true); } }, icone('i-ouvir'), 'Ouvir')];
    if (idx > 0) acoes.push(el('button', { type: 'button', class: 'ficha', onclick: () => app.alterar(C.juntarComAnterior(d, f.id), `frase das ${seg(f.inicio)} s juntada à anterior`) }, icone('i-juntar'), 'Juntar à frase anterior'));
    const fila3 = el('div', { class: 'fila' }, ...acoes);
    const det = el('details', { open: tempoAberto || null, ontoggle: e => { tempoAberto = e.target.open; } },
      el('summary', {}, 'Tempo', el('b', {}, `${seg(f.inicio)} a ${seg(f.fim)} s`)), tempos(f));
    return el('div', { class: 'edicao' }, fila1, fila2, fila3, det);
  }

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

  // a barra de ações da palavra aparece logo por baixo da palavra
  function posicionar(barra, span) {
    if (!barra || !span || !barra.isConnected) return;
    const li = barra.closest('.frase'), rl = li.getBoundingClientRect(), rs = span.getBoundingClientRect();
    barra.style.top = (rs.bottom - rl.top + 8) + 'px';
    barra.style.left = Math.max(8, Math.min(rs.left - rl.left, rl.width - barra.offsetWidth - 8)) + 'px';
  }
  function fecharBarra() { palavraAberta = null; const b = ol.querySelector('.barra-palavra'); if (b) b.remove(); }

  function escolher(id, focar = true) {
    if (app.sel === id) return;
    app.sel = id; palavraAberta = null; desenhar(); app.avisar('sel', id);
    const f = app.dialogo.frases.find(x => x.id === id);
    if (f && !app.aTocar) app.irPara(f.fim, true);
    const li = ol.querySelector(`[data-id="${id}"]`);
    if (li) { li.scrollIntoView({ block: 'nearest' }); if (focar) li.focus({ preventScroll: true }); }
  }

  function editarPalavra(span, f, i) {
    palavraAberta = { id: f.id, i };
    const antigo = f.palavras[i].texto;
    const li = span.closest('.frase');
    const velha = li.querySelector('.barra-palavra'); if (velha) velha.remove();
    const bp = barraPalavra(f, i); li.append(bp); posicionar(bp, span);
    try { span.contentEditable = 'plaintext-only'; } catch { span.contentEditable = 'true'; }
    if (!span.isContentEditable) span.contentEditable = 'true';
    span.spellcheck = false; span.focus();
    const r = document.createRange(); r.selectNodeContents(span); const s = getSelection(); s.removeAllRanges(); s.addRange(r);
    let feito = false;
    const fechar = guardar => {
      if (feito) return; feito = true; span.contentEditable = 'false';
      const novo = span.textContent.replace(/\s+/g, ' ').trim();
      if (guardar && novo && novo !== antigo) app.alterar(C.reescreverPalavra(app.dialogo, f.id, i, novo), `“${antigo}” corrigido para “${novo}”`);
      else span.textContent = antigo;
    };
    span.addEventListener('keydown', e => {
      if (e.key === 'Enter') { e.preventDefault(); fechar(true); li.focus(); }
      if (e.key === 'Escape') { e.preventDefault(); fechar(false); fecharBarra(); li.focus(); }
      e.stopPropagation();
    });
    span.addEventListener('blur', () => fechar(true), { once: true });
  }

  ol.addEventListener('click', e => {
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
    if (tipo === 'dialogo') { if (app.sel && !app.dialogo.frases.some(f => f.id === app.sel)) app.sel = null; desenhar(); }
    if (tipo === 'passo' && (dado === 'corrigir' || dado === 'ajustar')) desenhar();
    if (tipo === 'agora') marcarAgora(dado);
  });
}
