// Passo Ajustar · sliders-espécime por característica da voz, em três âmbitos: cena, voz, esta frase.
// Cada slider mostra "am" desenhado em cinco valores do que ele mexe; o valor mais perto do atual fica aceso.
// Arrastar só pré-visualiza; largar guarda no .json (e pode desfazer-se).
import { ORIGEM, resolver, definir, repor, origemDe } from '../ajustes.js';
import { FONTES } from '../fontes.js';

const $ = id => document.getElementById(id);
const num = (x, casas = 2) => (+x).toFixed(casas).replace(/\.?0+$/, '').replace('.', ',');

// como cada emoção mexe nas letras, com as mesmas contas do motor; a = força da emoção (0 a 1, o slider vai até 2×)
const FORMA_EMOCAO = {
  raiva: v => { const a = v / 2; return `'ANGL' ${Math.round(Math.min(100, 125 * a))},'GRAD' ${Math.round(150 * a)},'XOPQ' ${Math.round(96 + 79 * a)},'wght' ${Math.round(600 + 210 * a)},'wdth' ${Math.round(100 + 8 * a)}`; },
  alegria: v => { const a = v / 2; return `'YTLC' ${Math.round(514 + 56 * a)},'wdth' ${Math.round(100 + 32 * a)},'wght' ${Math.round(600 + 90 * a)},'ROND' ${Math.round(Math.min(100, 110 * a))},'WOBL' ${Math.round(Math.min(35, 50 * a))}`; },
  tristeza: v => { const a = v / 2; return `'YTUC' ${Math.round(712 - 184 * a)},'YTLC' ${Math.round(514 - 98 * a)},'wght' ${Math.round(600 - 230 * a)},'wdth' ${Math.round(100 - 12 * a)},'ROND' ${Math.round(60 * a)}`; },
  medo: v => { const a = v / 2; return `'YOPQ' ${Math.round(79 - 29 * a)},'wght' ${Math.round(600 - 190 * a)},'wdth' ${Math.round(100 - 25 * a)},'slnt' ${Math.round(-9 * a)},'WOBL' ${Math.round(20 * a)}`; },
  surpresa: v => { const a = v / 2; return `'wdth' ${Math.round(Math.min(151, 100 + 85 * a))},'YTLC' ${Math.round(514 + 56 * a)},'XOPQ' ${Math.round(96 - 35 * a)},'wght' ${Math.round(600 - 130 * a)}`; },
  nojo: v => { const a = v / 2; return `'wdth' ${Math.round(100 - 62 * a)},'YTLC' ${Math.round(514 - 60 * a)},'ANGL' ${Math.round(90 * a)},'wght' ${Math.round(600 + 90 * a)}`; },
  neutro: () => `'wght' 600`,
};
const mult = v => v === 1 ? 'normal' : `${num(v)}×`;
const CARACT = [
  { k: 'expressividade', nome: 'Expressividade', sub: 'tudo de uma vez', min: 0, max: 1, passo: 0.05, amostras: [0, 0.25, 0.5, 0.75, 1], eixo: v => `'wght' ${Math.round(420 + 480 * v)},'wdth' ${(100 - 40 * v).toFixed(0)}`, txt: v => `${1 + Math.round(v * 4)}/5` },
  { k: 'intensidade', nome: 'Intensidade', sub: 'peso e tamanho', min: 0, max: 2, passo: 0.05, amostras: [0, 0.5, 1, 1.5, 2], eixo: v => `'wght' ${Math.round(300 + 350 * v)}`, txt: mult },
  { k: 'ritmo', nome: 'Ritmo', sub: 'largura e espaço', min: 0, max: 2, passo: 0.05, amostras: [0, 0.5, 1, 1.5, 2], eixo: v => `'wdth' ${(100 - 35 * v).toFixed(0)},'wght' 600`, txt: mult },
  // melodia: o vibrato só se vê a mexer, por isso os espécimes tremem (parados se o sistema pedir menos movimento)
  { k: 'melodia', nome: 'Melodia', sub: 'vibrato nas notas longas', min: 0, max: 2, passo: 0.05, amostras: [0, 0.5, 1, 1.5, 2], eixo: v => `'WOBL' ${Math.round(25 * v)},'wght' 600`, vibra: true, txt: mult },
  { k: 'emocao', nome: 'Emoção', sub: null, min: 0, max: 2, passo: 0.05, amostras: [0, 0.5, 1, 1.5, 2], eixo: null, txt: mult, serif: true },
  { k: 'fluidez', nome: 'Fluidez', sub: 'Macio e Mão', min: 0, max: 0.2, passo: 0.01, amostras: [0, 0.05, 0.1, 0.15, 0.2], eixo: v => `'ROND' ${Math.round(500 * v)},'WOBL' ${Math.round(100 * v)},'wght' 600`, txt: v => v == null ? 'automática' : `${Math.round(v * 100)}%`, auto: true },
];
const EFEITOS = [
  ['massa', 'Massa', 'A palavra forte empurra as vizinhas.'],
  ['letra', 'Letra prolongada', 'A vogal esticada na fala alarga-se.'],
  ['atropelo', 'Atropelo', 'A voz que interrompe entra por cima da outra.'],
  ['anafora', 'Anáfora', 'O início repetido fica no mesmo sítio.'],
  ['sussurro', 'Sussurro', 'A frase sussurrada fica leve e aberta.'],
];

// pontos de partida: põem várias características de uma vez, no âmbito escolhido
const PREDEFINIDOS = [
  ['Contido', { expressividade: 0.4, intensidade: 0.7, ritmo: 0.8, melodia: 0.6, emocao: 0.6 }],
  ['Da análise', null],
  ['Vivo', { expressividade: 0.9, intensidade: 1.25, ritmo: 1.2, melodia: 1.4, emocao: 1.3 }],
  ['Ao máximo', { expressividade: 1, intensidade: 1.8, ritmo: 1.6, melodia: 2, emocao: 2 }],
];

export function iniciarAjustar(app) {
  const pre = $('predefinidos'); let comparar = false;
  const btComparar = document.createElement('button'); btComparar.type = 'button'; btComparar.className = 'comparar'; btComparar.textContent = 'Comparar sem ajustes'; btComparar.setAttribute('aria-pressed', 'false');
  btComparar.addEventListener('click', () => { comparar = !comparar; btComparar.setAttribute('aria-pressed', String(comparar)); app.preverAjustes(comparar ? undefined : app.dialogo.ajustes); if (!app.repetir) app.repetirFrase(fraseVista()); rotulo(); });
  pre.append(...PREDEFINIDOS.map(([nome, v]) => { const b = document.createElement('button'); b.type = 'button'; b.className = 'pre'; b.dataset.nome = nome; b.textContent = nome;
    b.addEventListener('click', () => {
      despachar(); let a = app.dialogo.ajustes;
      for (const k of ['expressividade', 'intensidade', 'ritmo', 'melodia', 'emocao']) a = v ? definir(a, app.ambito, alvo(), k, v[k]) : repor(a, app.ambito, alvo(), k);
      guardar(a, `${nome} (${nomeAmbito()})`); app.repetirFrase(fraseVista()); rotulo();
    }); return b; }), btComparar);
  // ecrã largo: os sliders ocupam a coluna da esquerda e o palco fica grande; estreito: por baixo do palco
  const painelAj = $('painel-ajustar'), casaCamara = document.createComment('painel-ajustar'), estreito = matchMedia('(max-width:900px)');
  painelAj.before(casaCamara);
  const arrumar = () => { if (estreito.matches) casaCamara.after(painelAj); else $('ecra-ajustar').append(painelAj); };
  arrumar(); estreito.addEventListener('change', arrumar);
  $('efeitos').open = !estreito.matches;
  $('seguir-ajustar').addEventListener('click', () => app.irPasso('exportar'));
  $('frase-ant').addEventListener('click', () => app.avisar('saltar', -1)); $('frase-seg').addEventListener('click', () => app.avisar('saltar', 1));
  const caixa = $('especimes'), efeitos = $('efeitos-lista');
  let rascunho = null; // ajustes a ser arrastados (ainda não guardados)
  let pendente = null;  // guardar adiado: as setas do teclado disparam "change" a cada toque; junta-se tudo num só passo do histórico

  const frase = () => app.dialogo && app.dialogo.frases.find(f => f.id === app.sel);
  const vozAtual = () => (frase() || app.dialogo.frases[0] || { voz: 'A' }).voz;
  const alvo = () => app.ambito === 'cena' ? null : app.ambito === 'voz' ? vozAtual() : app.sel;
  // a "frase" que representa o âmbito, para ler o valor que se vê e de onde vem
  const representante = () => app.ambito === 'cena' ? { id: '\u0000', voz: '\u0000' } : app.ambito === 'voz' ? { id: '\u0000', voz: vozAtual() } : frase();
  const nomeNivel = n => ({ cena: 'da cena', voz: `da voz ${vozAtual()}`, frase: 'desta frase', origem: 'da análise' })[n];
  const nomeAmbito = () => ({ cena: 'cena', voz: `voz ${vozAtual()}`, frase: 'esta frase' })[app.ambito];

  function guardar(ajustes, mensagem) { despachar(); rascunho = null; app.alterar({ ...app.dialogo, ajustes }, mensagem); }
  function guardarDepois(mensagem) {
    clearTimeout(pendente && pendente.t);
    pendente = { mensagem, t: setTimeout(despachar, 450) };
  }
  function despachar() {
    if (!pendente) return;
    clearTimeout(pendente.t); const m = pendente.mensagem; pendente = null;
    if (rascunho) { const aj = rascunho; rascunho = null; app.alterar({ ...app.dialogo, ajustes: aj }, m); }
  }
  // a frase que se vê enquanto se ajusta: a escolhida, ou a do tempo atual
  const fraseVista = () => frase() || app.dialogo.frases.find(f => f.id === app.motor.fraseEm(app.t)) || app.dialogo.frases.find(f => f.inicio >= app.t) || app.dialogo.frases[0];
  function rotulo() {
    const f = app.repetir && app.dialogo.frases.find(x => x.id === app.repetir.id);
    $('palco-rotulo').textContent = comparar ? 'Sem ajustes' : `A ajustar: ${nomeAmbito()}` + (f ? ` · a repetir a frase das ${num(f.inicio, 1)} s` : '');
    $('palco-rotulo').hidden = false;
  }
  function mexer(chave, valor) {
    comparar = false; btComparar.setAttribute('aria-pressed', 'false');
    rascunho = definir(rascunho || app.dialogo.ajustes, app.ambito, alvo(), chave, valor); app.preverAjustes(rascunho);
    if (!app.repetir) { app.repetirFrase(fraseVista()); rotulo(); }
  }

  // a fonte que a app dá sozinha a uma voz, pelo modo de falar
  const automatica = voz => app.motor.fonteAutomatica(voz);
  // a fonte: a automática ou uma à escolha, no âmbito escolhido. Cada botão mostra o nome na própria letra
  function escolhaDeFonte(r, aj) {
    const de = origemDe(aj, representante(), 'fonte'), h = document.createElement('h2'), vem = document.createElement('span'), lista = document.createElement('div'), cena = app.ambito === 'cena';
    h.id = 'fontes-t'; h.textContent = 'Fonte'; vem.className = 'vem'; vem.textContent = cena ? 'Para cada pessoa ter a sua, escolhe “Voz” aqui em cima.' : `${r.fonte ? FONTES[r.fonte].nome : 'automática'} · ${nomeNivel(de)}`; lista.className = 'fontes-lista';
    const botao = (k, nome, familia, sub) => {
      const b = document.createElement('button'); b.type = 'button'; b.className = 'pre fonte'; b.id = 'fonte-' + (k || 'auto'); b.setAttribute('aria-pressed', String(r.fonte === k));
      const n = document.createElement('span'); n.textContent = nome; if (familia) n.style.fontFamily = familia; b.append(n); if (sub) { const s = document.createElement('small'); s.textContent = sub; b.append(s); }
      b.addEventListener('click', () => { if (r.fonte === k && !comparar) return; despachar(); // “Automática” onde nada mais largo manda é só tirar a escolha
        const sem = repor(app.dialogo.ajustes, app.ambito, alvo(), 'fonte'), a = k || resolver(sem, representante()).fonte ? definir(app.dialogo.ajustes, app.ambito, alvo(), 'fonte', k) : sem;
        guardar(a, `Fonte ${k ? FONTES[k].nome : 'automática'} (${nomeAmbito()})`); if (!app.repetir) { app.repetirFrase(fraseVista()); rotulo(); } });
      return b;
    };
    lista.append(botao(null, 'Automática', null, cena ? 'pelo modo de falar' : FONTES[automatica(vozAtual())].nome), ...Object.entries(FONTES).map(([k, f]) => botao(k, f.curto, `"${f.amostra}"`)));
    $('fontes').replaceChildren(h, vem, lista);
  }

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
      const bt = document.createElement('button'); bt.type = 'button'; bt.textContent = 'Repor'; bt.id = 'repor-' + c.k;
      bt.setAttribute('aria-label', `Repor ${c.nome} (${nomeAmbito()})`);
      bt.addEventListener('click', () => guardar(repor(app.dialogo.ajustes, app.ambito, alvo(), c.k), `${c.nome} reposta (${nomeAmbito()})`));
      vem.append(' ', bt);
    }
    const desc = document.createElement('span'); desc.textContent = desc.title = sub;
    lab.append(b, desc, vem);
    const faixa = document.createElement('div'); faixa.className = 'faixa';
    const am = document.createElement('div'); am.className = 'amostras'; am.setAttribute('aria-hidden', 'true');
    const efetivo = valor ?? 0.1;
    const perto = c.amostras.reduce((m, x, i) => Math.abs(x - efetivo) < Math.abs(c.amostras[m] - efetivo) ? i : m, 0);
    c.amostras.forEach((x, i) => {
      const s = document.createElement('span'); s.textContent = 'am'; s.style.fontVariationSettings = eixo(x);
      if (c.vibra && x > 0) { s.classList.add('vibra'); s.style.setProperty('--fvs-a', eixo(0)); s.style.setProperty('--fvs-b', eixo(x)); }
      const ft = r.fonte || (c.serif && frase() ? automatica(frase().voz) : 'dito'); if (ft !== 'dito') s.style.fontFamily = FONTES[ft].familia;
      if (i === perto) s.classList.add('perto'); am.append(s);
    });
    const range = document.createElement('input');
    Object.assign(range, { type: 'range', id: idr, min: c.min, max: c.max, step: c.passo, value: efetivo });
    range.setAttribute('aria-valuetext', c.txt(valor));
    range.addEventListener('input', () => {
      mexer(c.k, +range.value); val.textContent = `${c.txt(+range.value)} · ${nomeNivel(app.ambito)}`; range.setAttribute('aria-valuetext', c.txt(+range.value));
      const p = c.amostras.reduce((m, x, i) => Math.abs(x - range.value) < Math.abs(c.amostras[m] - range.value) ? i : m, 0);
      am.querySelectorAll('span').forEach((s, i) => s.classList.toggle('perto', i === p));
    });
    range.addEventListener('change', () => guardarDepois(`${c.nome} ${c.txt(+range.value)} (${nomeAmbito()})`));
    faixa.append(am, range);
    if (c.auto) {
      const lb = document.createElement('label'); lb.className = 'auto';
      const cb = document.createElement('input'); cb.type = 'checkbox'; cb.checked = valor == null; cb.id = idr + '-auto';
      cb.addEventListener('change', () => guardar(cb.checked ? definir(app.dialogo.ajustes, app.ambito, alvo(), c.k, null) : definir(app.dialogo.ajustes, app.ambito, alvo(), c.k, 0.1),
        cb.checked ? `${c.nome} automática (${nomeAmbito()})` : `${c.nome} fixa (${nomeAmbito()})`));
      lb.append(cb, 'Automática (vem da fala)'); faixa.append(lb);
    }
    wrap.append(lab, faixa);
    return wrap;
  }

  function linhaEfeito([k, nome, sub], r) {
    const lb = document.createElement('div'); lb.className = 'efeito';
    const t = document.createElement('label'); t.htmlFor = 'ef-' + k;
    const b = document.createElement('b'); b.textContent = nome; const sm = document.createElement('small'); sm.textContent = sub; t.append(b, sm);
    const inp = document.createElement('input'); Object.assign(inp, { type: 'range', id: 'ef-' + k, min: 0, max: 1, step: 0.05, value: r.efeitos[k] });
    inp.setAttribute('aria-valuetext', Math.round(r.efeitos[k] * 100) + '%');
    const v = document.createElement('span'); v.textContent = Math.round(r.efeitos[k] * 100) + '%'; v.setAttribute('aria-hidden', 'true');
    inp.addEventListener('input', () => { mexer('efeitos.' + k, +inp.value); v.textContent = Math.round(inp.value * 100) + '%'; inp.setAttribute('aria-valuetext', v.textContent); });
    inp.addEventListener('change', () => guardarDepois(`${nome} ${Math.round(inp.value * 100)}% (${nomeAmbito()})`));
    lb.append(t, inp, v);
    return lb;
  }

  function desenhar() {
    if (!app.dialogo || app.passo !== 'ajustar') return;
    if (pendente) { const ia = !!rascunho; despachar(); if (ia) return; } // despachar volta a chamar desenhar() com o valor já guardado
    const painel = $('painel-ajustar'), ae = document.activeElement;
    const foco = ae && painel.contains(ae) && ae.id ? ae.id : null, rolar = painel.scrollTop;
    if (app.ambito === 'frase' && !frase()) app.ambito = 'cena';
    const aj = app.dialogo.ajustes, r = resolver(aj, representante());
    for (const b of document.querySelectorAll('.ambito .seg')) {
      b.setAttribute('aria-pressed', String(b.dataset.ambito === app.ambito));
      b.disabled = b.dataset.ambito === 'frase' && !frase();
    }
    $('ambito-voz').textContent = vozAtual();
    const fv = fraseVista(); $('frase-vista').textContent = fv ? fv.palavras.map(w => w.texto).join(' ') : '';
    $('ambito-dica').textContent = app.ambito === 'cena' ? 'Vale para todas as vozes e frases que não tenham ajuste próprio.'
      : app.ambito === 'voz' ? `Vale para todas as frases da voz ${vozAtual()}, por cima da cena.` : 'Vale só para a frase escolhida, por cima da voz e da cena.';
    comparar = false; btComparar.setAttribute('aria-pressed', 'false'); btComparar.disabled = !aj || ![aj.cena, ...Object.values(aj.vozes || {}), ...Object.values(aj.frases || {})].some(c => c && Object.keys(c).length);
    for (const b of pre.querySelectorAll('.pre')) { const v = PREDEFINIDOS.find(p => p[0] === b.dataset.nome)[1] || ORIGEM; b.setAttribute('aria-pressed', String(['expressividade', 'intensidade', 'ritmo', 'melodia', 'emocao'].every(k => Math.abs(v[k] - r[k]) < 1e-9))); }
    escolhaDeFonte(r, aj);
    caixa.replaceChildren(...CARACT.map(c => linhaCaract(c, r, aj)));
    efeitos.replaceChildren(...EFEITOS.map(e => linhaEfeito(e, r)));
    painel.scrollTop = rolar;
    // o foco fica onde estava (o slider ou a caixa); se era "Repor", que desapareceu, vai para o slider
    const voltar = foco && ($(foco) || (foco.startsWith('repor-') && $('aj-' + foco.slice(6))));
    if (voltar) voltar.focus({ preventScroll: true });
    if (app.repetir) { const f = fraseVista(); if (f && f.id !== app.repetir.id) app.repetirFrase(f); }
    rotulo();
  }

  for (const b of document.querySelectorAll('.ambito .seg')) b.addEventListener('click', () => { despachar(); app.ambito = b.dataset.ambito; desenhar(); });

  app.ouvir((tipo) => { if (tipo === 'dialogo' || tipo === 'sel' || tipo === 'passo') desenhar(); });
}
export { ORIGEM };
