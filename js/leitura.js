// Ler a letra: o que se mediu na voz e o que isso fez à forma da palavra que se está a ouvir.
// As contas vêm do motor (motor.leitura): tira-se uma causa, compõe-se a frase outra vez e vê-se o que mudou na letra.
import { FONTES } from './fontes.js';
const $ = id => document.getElementById(id);
const pc = x => Math.round(x * 100) + '%';
const junta = xs => xs.length < 2 ? xs.join('') : xs.slice(0, -1).join(', ') + ' e ' + xs.at(-1);

// eixo → [mínimo que se nota, o que faz a subir, o que faz a descer]
const EFEITO = { wght: [35, 'mais pesada', 'mais leve'], wdth: [5, 'mais larga', 'mais estreita'], YTLC: [18, 'mais alta', 'mais baixa'], ANGL: [15, 'com cantos', null], XOPQ: [20, 'hastes grossas', null], YOPQ: [8, null, 'traços finos'], slnt: [2.5, null, 'inclinada'], ROND: [15, 'macia', null], WOBL: [8, 'ondulada', null] };
// só a Dito tem XOPQ e YOPQ; só a Dito Serif não tem YTLC
const SEM = { serif: new Set(['YTLC', 'XOPQ', 'YOPQ']), derivada: new Set(['XOPQ', 'YOPQ']) };

/** O que um conjunto de diferenças nos eixos se vê fazer, do mais forte para o mais fraco. */
export function efeitos(dif, fonte = 'dito', max = 3) {
  return Object.entries(EFEITO).filter(([e]) => !SEM[FONTES[fonte].derivada ? 'derivada' : fonte]?.has(e))
    .map(([e, [min, mais, menos]]) => ({ peso: Math.abs(dif[e] || 0) / min, txt: dif[e] > 0 ? mais : menos }))
    .filter(x => x.txt && x.peso >= 1).sort((a, b) => b.peso - a.peso).slice(0, max).map(x => x.txt);
}

/** motor.leitura() → as quatro linhas do painel: {causa, medida (texto), nivel (0–1) ou null, faz}. */
export function descrever(l) {
  // a força não mexe na largura: se a linha ficou apertada por a palavra ser grande, isso diz-se à parte (rodape)
  const f = efeitos({ ...l.dif.forca, wdth: 0 }, l.fonte), r = efeitos(l.dif.ritmo, l.fonte), e = efeitos(l.dif.emocao, l.fonte), t = [], tam = l.tamanho.forca;
  if (tam > 1.05) f.push('maior'); else if (tam < 0.95) f.push('mais pequena');
  if (l.maiusculas) f.push('em maiúsculas');
  if (l.segura) r.push(`“${l.segura.toLowerCase()}” esticado`);
  if (l.sussurro > 0.3) f.push('fina, por ser sussurro');
  if (l.desvio > 0.012) t.push('sobe na linha'); else if (l.desvio < -0.012) t.push('desce na linha');
  const emo = Object.entries(l.mistura).sort((a, b) => b[1] - a[1]), sinal = x => (x > 0 ? '+' : x < 0 ? '−' : '') + Math.abs(x).toFixed(0), faz = (xs, normal, txt) => junta(xs) || (normal ? txt : 'sem diferença à vista');
  return [
    { causa: 'Força', medida: pc(l.forca), nivel: l.forca, faz: faz(f, Math.abs(l.forca - 0.5) <= 0.05, 'peso normal') },
    { causa: 'Ritmo', medida: l.ritmo > 0.6 ? 'depressa' : l.ritmo < 0.4 ? 'devagar' : 'médio', nota: ', nesta cena', nivel: l.ritmo, faz: faz(r, l.ritmo >= 0.4 && l.ritmo <= 0.6, 'largura normal') },
    { causa: 'Emoção', medida: emo.length > 1 ? `${emo[0][0]} + ${emo[1][0]}` : emo[0][0], nivel: null, faz: faz(e, emo[0][0] === 'neutro', 'forma normal') },
    { causa: 'Tom', medida: l.tom == null ? 'sem medida' : Math.abs(l.tom) < 0.5 ? 'o habitual' : `${sinal(l.tom)} ${Math.abs(l.tom).toFixed(0) === '1' ? 'meio-tom' : 'meios-tons'}`, nivel: l.tom == null ? null : Math.max(0, Math.min(1, 0.5 + l.tom / 12)), faz: junta(t) || 'fica na linha' },
  ];
}
/** O que não vem desta palavra: o tipo de letra (modo de falar da voz) e o espaço que havia na linha. */
export function rodape(l) {
  const m = l.modo, fala = m && { expressiva: 'costuma variar muito', regular: 'costuma variar pouco', equilibrada: 'costuma variar moderadamente' }[m.estilo], inclina = m && m.inclina >= 2.5;
  const letra = `${FONTES[l.fonte].nome}${inclina ? ' inclinada' : ''}`;
  return [l.escolhida ? `${letra}, escolhida por ti.` : fala ? `${letra}: a voz ${l.voz} ${fala}${inclina ? ' e falar depressa' : ''}.` : `${letra}.`,
    `Peso ${Math.round(l.eixos.wght)}, largura ${Math.round(l.eixos.wdth)}${l.estreitada >= 5 ? ': estreitada para caber na linha' : ''}.`];
}

export function iniciarLeitura(app) {
  const painel = $('leitura'), palavra = $('leitura-palavra'), eixos = $('leitura-eixos'), linhas = $('leitura-causas'), bt = $('ver-leitura');
  const PASSOS = ['carregar', 'corrigir', 'ajustar']; let ligada = false, chave = ''; // fechado ao abrir: o palco fica maior
  try { ligada = localStorage.getItem('leitura') === 'sim'; } catch { /* sem guarda local */ }
  function mostrar() {
    const da = PASSOS.includes(app.passo) && !!(app.dialogo || app.montra);
    painel.hidden = !(da && ligada); bt.hidden = !da; bt.setAttribute('aria-pressed', String(ligada));
    $('app').classList.toggle('com-leitura', !painel.hidden); chave = ''; if (!painel.hidden) ver(app.t);
  }
  function ver(t) {
    if (painel.hidden || app.ocupado) return;
    const l = app.motor.leitura(t); painel.classList.toggle('em-pausa', !l); if (!l) return;
    const d = descrever(l), pe = rodape(l), k = JSON.stringify([l.letras, d, pe]); if (k === chave) return; chave = k;
    palavra.replaceChildren(...l.letras.map(x => { const s = document.createElement('span'); s.textContent = x.ch; s.style.cssText = `font-family:${FONTES[x.fonte].familia};color:${x.cor}`; s.style.fontVariationSettings = x.fvs; return s; }));
    const k2 = Math.min(1, palavra.parentNode.clientWidth / Math.max(1, palavra.scrollWidth)); palavra.style.transform = k2 < 1 ? `scale(${k2.toFixed(3)})` : '';
    eixos.replaceChildren(...pe.map(x => Object.assign(document.createElement('span'), { textContent: x })));
    linhas.replaceChildren(...d.map(x => {
      const li = document.createElement('div'), dt = document.createElement('dt'), m = document.createElement('span'), dd = document.createElement('dd');
      dt.textContent = x.causa; m.textContent = x.medida; if (x.nota) { const n = document.createElement('small'); n.textContent = x.nota; m.append(n); } m.title = x.medida + (x.nota || ''); dt.append(' ', m); dd.textContent = x.faz;
      const b = document.createElement('i'); b.setAttribute('aria-hidden', 'true'); if (x.nivel == null) b.className = 'sem'; else b.style.setProperty('--n', x.nivel.toFixed(3));
      li.append(dt, b, dd); return li;
    }));
  }
  app.alternarLeitura = () => { if (bt.hidden) return; ligada = !ligada; try { localStorage.setItem('leitura', ligada ? 'sim' : 'nao'); } catch { /* idem */ } mostrar(); };
  bt.addEventListener('click', app.alternarLeitura);
  app.verLeitura = ver;
  new ResizeObserver(() => { chave = ''; ver(app.t); }).observe(palavra.parentNode); // a palavra volta a caber quando a caixa muda de largura
  app.ouvir(tipo => { if (tipo === 'passo' || tipo === 'dialogo' || tipo === 'montra') mostrar(); });
}
