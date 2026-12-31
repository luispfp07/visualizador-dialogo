// O motor do lettering: voz → eixos da fonte, composição, animação e receitas de emoção.
// Nasceu da demo v40 e desde 28 de dezembro de 2026 edita-se AQUI, à mão. O extrator antigo (ferramentas/extrair_motor.py)
// apagaria as receitas atuais e por isso já não escreve por cima deste ficheiro.
import { ORIGEM } from '../ajustes.js';
import { destacar } from './mistura.js';
import { FONTES, eFonte, hasteDe } from '../fontes.js';

export function criarMotor(palco, opcoes = {}) {
const AJ0 = ORIGEM;
let ajusteDe = null;
const AJ = p => { if(!ajusteDe) return AJ0; if(!p._aj) p._aj = ajusteDe(p.src || {voz:p.v}); return p._aj; };
// ---------- Dados do diálogo (escritos à mão) ----------
// [texto, intensidade 0–1, índice da letra prolongada opcional]; ["~", segundos] = pausa dentro da frase
const DIALOGO = [
  {v:'A', emo:'raiva',    mix:{raiva:.7,nojo:.3}, rate:.7,  gap:.4,  w:[['ONDE',.6],['É',.3],['QUE',.35],['ESTIVESTE?',.85]]},
  {v:'B', emo:'medo',     rate:.35, gap:.6,  w:[['EU…',.3],['~',.5],['SAÍ',.35],['SÓ',.3],['UM',.25],['BOCADINHO.',.35]]},
  {v:'A', emo:'surpresa', mix:{surpresa:.6,raiva:.4}, rate:.85, gap:.25, w:[['UM',.7],['BOCADINHO?!',.95,5]]},
  {v:'A', emo:'raiva',    rate:.9,  gap:.2,  w:[['SÃO',.8],['TRÊS',1,2],['DA',.5],['MANHÃ!',.95]]},
  {v:'B', emo:'tristeza', mix:{tristeza:.7,medo:.3}, rate:.15, gap:1.5, w:[['DESCULPA.',.3],['~',.6],['NÃO',.25],['QUERIA',.2],['PREOCUPAR-TE.',.25]]},
  {v:'A', emo:'neutro',   rate:.5,  gap:1.4, w:[['PRONTO.',.45],['ESTÁS',.4],['EM',.3],['CASA.',.55]]},
  {v:'B', emo:'surpresa', mix:{surpresa:.55,alegria:.45}, rate:.65, gap:.5,  w:[['TROUXE',.6],['PASTÉIS',.75],['DE',.3],['NATA!',.95,1]]},
  {v:'A', emo:'alegria',  rate:.6,  gap:.4,  w:[['PASTÉIS?',.8,4],['ENTÃO',.5],['PERDOO-TE!',.9]]}
];
const CAPS = 0.85; // v38: maiúsculas só a partir de 0,85 (decisão do Luís, 2 dez), sem máximos nem mínimos
const EMO_PT = {neutro:'neutro',alegria:'alegria',tristeza:'tristeza',raiva:'raiva',medo:'medo',surpresa:'surpresa',nojo:'nojo'};
// mistura de emoções da frase: {emoção: peso}, soma 1 (o caderno exporta as duas mais prováveis); sem mistura = só a emoção da frase
function mixOf(p){ if(p.mix && Object.keys(p.mix).length) return p.mix; return {[p.emo]:1}; }
function mixTxt(p){ const m=mixOf(p), k=Object.keys(m); return k.length<2 ? (EMO_PT[p.emo]||p.emo) : k.map(e=>`${EMO_PT[e]||e} ${Math.round(m[e]*100)}%`).join(' + '); }
function cleanMix(m, emo){
  if(!m || typeof m!=='object') return null;
  const o={}; let t=0; for(const k in m){ const v=+m[k]; if(EMO_PT[k] && v>0){ o[k]=v; t+=v; } }
  if(!t || !(emo in o)) return null; for(const k in o) o[k]=o[k]/t; return Object.keys(o).length>1 ? o : null; }

// tempos automáticos
let t = 0;
let phrases = DIALOGO.map((p,pi)=>{
  t += p.gap;
  const start = t; const words = [];
  for(const w of p.w){
    if(w[0]==='~'){ t += w[1]; continue; }
    const len = [...w[0]].length;
    const dur = (0.12 + 0.075*len) * (1.5 - p.rate);
    const first = words.length===0;
    let txt = w[1]>=CAPS ? w[0] : w[0].toLowerCase();
    if(first && w[1]<CAPS) txt = txt.charAt(0).toUpperCase()+txt.slice(1);
    words.push({text:txt, int:w[1], hold:(w[2]??-1), start:t, end:t+dur});
    t += dur + 0.04;
  }
  return {...p, idx:pi, start, end:t, words};
});
// a metamorfose usa o silêncio antes da frase: a frase entra um pouco antes de ser dita,
// para que a palavra já esteja legível quando se ouve
const isCalm = p => !!(p && p.momento && p.mtipo==='calmo');
function timing(ps){
  // a intensidade já chega relativa do caderno (vídeo + voz); 0,5 = esforço normal
  ps.forEach(p=>p.words.forEach((w,i)=>{
    w.rel = w.int - 0.5;
    const nx=p.words[i+1];
    // quebra de linha onde o discurso parte: pausa curta ou pontuação
    w.brk = !!nx && ((nx.start - w.end) >= 0.12 || /[,.;:?!…]$/.test(w.text));
  }));
  ps.forEach((p,i)=>{ const prev=ps[i-1]; p.show = prev ? Math.max(prev.end+0.05, Math.min(p.start, p.start-0.45)) : p.start; p.show=Math.min(p.show,p.start); });
  ps.forEach((p,i)=>{
    const next = ps[i+1];
    const until = next ? next.show : p.end + 1.6;
    p.fadeAt = ((next ? next.start : p.end + 1.6) - p.end > 1.5) ? Math.min(until, p.end + 0.45) : until; // pausa longa (≥1,5 s): desaparece
    if(isCalm(p)) p.fadeAt = Math.min(until, p.end + 1.0);          // momento calmo: fica a pesar no silêncio
    if(next && isCalm(next)) p.fadeAt = Math.min(p.fadeAt, Math.max(p.end + 0.1, next.show - 0.3)); // e chega a um ecrã vazio
    p.until = until;
    // duração da metamorfose: nunca mais de ~metade do tempo em que a frase está no ecrã antes de acabar
    p.md = Math.max(0.15, Math.min(0.6, 0.5*(p.end - p.show)));
  });
}
timing(phrases);
let TOTAL = phrases[phrases.length-1].until + 0.3;
const EXEMPLO_TXT = JSON.stringify(phrases), EXEMPLO_TOTAL = TOTAL;
const EXEMPLO = {get phrases(){ return JSON.parse(EXEMPLO_TXT); }, TOTAL:EXEMPLO_TOTAL};

function caseFor(txt, int, first){
  // mantém a caixa da transcrição (nomes próprios, "I"); só a força passa a palavra a maiúsculas
  let out = int>=CAPS ? txt.toUpperCase() : txt;
  if(first && int<CAPS) out = out.charAt(0).toUpperCase()+out.slice(1);
  return out;
}
// ---------- Frase inteira e momento dentro da frase (v28) ----------
// Palavras funcionais: uma linha nunca acaba nelas (Lupton: quebras pelo sentido)
const FUNC_W = new Set(('a an the of to in on at for by with from into and or but nor if as so than that this these those my your his her its our their '+
  'i you he she we they me him us them is are was were be been am do does did not no '+
  'o os as um uma uns umas de da do das dos em no na nos nas ao aos à às pelo pela pelos pelas por para com sem que e ou mas se meu minha meus minhas teu tua seu sua nem lhe me te').split(' '));
const bareW = t=>String(t||'').toLowerCase().replace(/[^\p{L}']/gu,'');
const isFuncW = w=>FUNC_W.has(bareW(w.raw||w.text));
const FIM_FRASE = /[.?!…]["'”’»)]*$/;
// o momento é ênfase DENTRO da frase: no máximo um grupo de até 3 palavras seguidas
function limitarMomento(p){
  const runs=[]; let r=null;
  p.words.forEach((w,i)=>{ if(w.momento){ if(!r){ r=[]; runs.push(r);} r.push(i);} else r=null; });
  if(!runs.length) return;
  const mean=ix=>ix.reduce((a,i)=>a+p.words[i].int,0)/ix.length;
  let best=runs.reduce((a,b)=>mean(b)>mean(a)?b:a);
  while(best.length>3){ // fica a janela de 3 mais forte
    best = p.words[best[0]].int < p.words[best[best.length-1]].int ? best.slice(1) : best.slice(0,-1); }
  // o momento não começa nem acaba numa palavra funcional ("The full might" -> "full might")
  while(best.length>1 && isFuncW(p.words[best[0]])) best=best.slice(1);
  while(best.length>1 && isFuncW(p.words[best[best.length-1]])) best=best.slice(0,-1);
  p.words.forEach((w,i)=>{ if(!best.includes(i)){ w.momento=false; w.mtipo=null; } });
}
// uma pausa dramática não parte a fala: frases seguidas da mesma voz, em que a anterior
// não acabou (sem ponto final), juntam-se numa só que se vai construindo no ecrã
function juntarPausas(ps){
  const out=[];
  ps.forEach(p=>{
    const prev=out[out.length-1];
    const last=prev && prev.words[prev.words.length-1];
    if(prev && prev.v===p.v && !FIM_FRASE.test(last.raw||last.text) && p.start-prev.end<=3.0
       && prev.words.length+p.words.length<=16){
      [prev,p].forEach(q=>{ if(q.momento){ q.words.forEach(w=>{ w.momento=true; w.mtipo=q.mtipo||'forte'; }); q.momento=false; q.mtipo=null; } });
      if(p.words[0] && p.words[0].int<CAPS && p.words[0].raw) p.words[0].text=caseFor(p.words[0].raw, p.words[0].int, false);
      [prev,p].forEach(q=>q.words.forEach(w=>{ if(!w.emix){ w.emix=mixOf(q); w.emo=q.emo; } }));
      prev.words.push(...p.words); prev.end=p.end;
    } else out.push(p);
  });
  out.forEach((p,i)=>{ p.idx=i; if(!p.momento) limitarMomento(p); });
  return out;
}

// o momento volta a ser isolado (decisão de 1 dez, tarde): o grupo de palavras do momento
// sai da frase e ganha ecrã próprio, com o que vem antes e depois em frases separadas
function isolarMomentos(ps){
  const out=[];
  ps.forEach(p=>{
    const ix=p.words.map((w,i)=>w.momento?i:-1).filter(i=>i>=0);
    if(p.momento || !ix.length || ix.length===p.words.length){
      if(!p.momento && ix.length){ p.momento=true; p.mtipo=p.words[ix[0]].mtipo||'forte'; }
      out.push(p); return; }
    const a=ix[0], b=ix[ix.length-1]+1, tipo=p.words[a].mtipo||'forte';
    const mk=(ws,mom)=>({...p, src:p.src?JSON.parse(JSON.stringify(p.src)):null, words:ws, momento:mom, mtipo:mom?tipo:null,
                         start:ws[0].start, end:ws[ws.length-1].end});
    if(a>0) out.push(mk(p.words.slice(0,a),false));
    out.push(mk(p.words.slice(a,b),true));
    if(b<p.words.length) out.push(mk(p.words.slice(b),false));
  });
  out.forEach((p,i)=>p.idx=i);
  return out;
}

// v38: o ritmo do caderno é absoluto (3–8 sílabas/s) e satura (canto = 0, discussão = 1).
// Aqui passa a ser relativo ao próprio vídeo: sílabas por segundo de fala, entre o percentil 10 e o 90.
function silabas(t){ const m=String(t).toLowerCase().match(/[aeiouyáéíóúâêôãõàèìòùäëïöü]+/g); return Math.max(1, m?m.length:1); }
function ritmoRelativo(ps){
  const sps=ps.map(p=>{ let s=0, d=0; p.words.forEach(w=>{ s+=silabas(w.raw||w.text); d+=Math.max(0.05,w.end-w.start); }); return s/Math.max(0.2,d); });
  const so=[...sps].sort((a,b)=>a-b), pc=q=>so[Math.min(so.length-1,Math.max(0,Math.round(q*(so.length-1))))];
  const lo=pc(0.1), hi=pc(0.9);
  ps.forEach((p,i)=>{ p.rate0=p.rate; p.rate = hi-lo>0.3 ? clamp((sps[i]-lo)/(hi-lo),0,1) : 0.5; });
}
// Ficheiro de dados do caderno de análise (formato "dialogo-voz") -> frases da demo
function fromDados(d){
  if(!d || !Array.isArray(d.frases)) throw new Error('não é um ficheiro de dados do caderno (falta "frases")');
  const ps = d.frases.filter(f=>f.palavras && f.palavras.length).map((f,pi)=>{
    const words = f.palavras.map((w,wi)=>({
      raw: String(w.texto), src: w, momento: !!w.momento, mtipo: w.momento ? (w.momento_tipo==='calmo'?'calmo':'forte') : null,
      text: caseFor(String(w.texto), +w.intensidade||0, wi===0),
      int: clamp(+w.intensidade||0,0,1), hold: Number.isInteger(w.prolongar)?w.prolongar:-1,
      start:+w.inicio, end:+w.fim }));
    const emo = EMO_PT[f.emocao] ? f.emocao : 'neutro';
    const mix = cleanMix(f.emocao_mistura, emo);
    const src={...f}; delete src.palavras;
    const mInt0 = words.reduce((a,w)=>a+w.int,0)/words.length;
    const mtipo = f.momento ? (f.momento_tipo==='calmo'||f.momento_tipo==='forte' ? f.momento_tipo : (mInt0>=0.55?'forte':'calmo')) : null;
    return {src, mtipo, v: String(f.voz||'A'), momento: !!f.momento, emo, mix, rate: clamp(+f.ritmo||0.5,0,1), gap:+f.pausa_antes||0, idx:pi,
            start: words[0].start, end: words[words.length-1].end, words};
  });
  ritmoRelativo(ps);
  const ps2 = isolarMomentos(juntarPausas(ps));
  timing(ps2);
  const dur = +((d.origem||{}).duracao)||0;
  return {phrases: ps2, TOTAL: Math.max(dur, ps2.length ? ps2[ps2.length-1].until : 1)};
}

// ---------- Modos ----------
const MODES = [
  {id:'cartaz', key:'cartazO', wave:false, name:'Cartaz expressivo', desc:'Bloco justificado, entrelinha apertada, metamorfose rápida entre frases; entre trocas o bloco fica parado.', profile:true, pos:true, color:true}
];
MODES.forEach(m=>{ m.font = m.font || 'Dito'; });
const unitsOf = (w, mode)=> mode.id==='script' ? [w.text] : [...w.text];
const css = getComputedStyle(document.documentElement);
const COL = {cream:css.getPropertyValue('--cream').trim()};
// ---------- Cor: a voz manda no matiz, a emoção tinge (pesquisa de 1 dez) ----------
// Matiz = quem fala (cor base fixa por voz, escolhida para se distinguir com daltonismo e em luminosidade).
// Croma = perfil de voz (expressiva mais viva, regular mais apagada).
// Luminosidade (±8) e matiz (±6°) = emoção dominante da frase, misturada como a emocao_mistura, × expressividade.
// Contraste sobre vídeo: só se limita a luminosidade (nunca abaixo de COR_LMIN).
const COR_BASE = {laranja:{L:.759,C:.160,h:60}, lilas:{L:.760,C:.133,h:299.8}, menta:{L:.900,C:.110,h:170}};
// Até 9 vozes: a POSIÇÃO diz quem fala (4 cantos, 4 meios dos lados, centro); a cor só reforça.
// As 3 cores repetem-se em xadrez: duas posições vizinhas (lado a lado ou em cima/em baixo) nunca têm a mesma cor.
//   laranja  lilás    menta
//   lilás    menta    laranja
//   menta    laranja  lilás
const POS9 = {A:'tl', B:'br', C:'mc', D:'tr', E:'bl', F:'tc', G:'bc', H:'ml', I:'mr'};
const POS9_TXT = {tl:'topo esq.', tc:'topo', tr:'topo dir.', ml:'meio esq.', mc:'centro', mr:'meio dir.', bl:'base esq.', bc:'base', br:'base dir.'};
const XADREZ = {tl:'laranja', tc:'lilas', tr:'menta', ml:'lilas', mc:'menta', mr:'laranja', bl:'menta', bc:'laranja', br:'lilas'};
function posDe(v){ return POS9[v] || 'mc'; }
function baseDe(v){ return COR_BASE[XADREZ[posDe(v)]]; }
const COR_EMO = { // dL (0–1), dh (graus, + = mais quente), fator de croma
  alegria:{dL:.08, dh:6, c:1.10}, surpresa:{dL:.06, dh:0, c:1.10}, neutro:{dL:0, dh:0, c:1},
  tristeza:{dL:-.08, dh:-6, c:.75}, medo:{dL:-.06, dh:-4, c:.85}, raiva:{dL:-.04, dh:4, c:1.15}, nojo:{dL:-.04, dh:0, c:.85}
};
const COR_LMIN = 0.70;
const COR = {modo:'voz', tinta:'auto', unica:'#f3ecdf'};
function oklchHex(L,C,h){
  const a=C*Math.cos(h*Math.PI/180), b=C*Math.sin(h*Math.PI/180);
  const l_=L+0.3963377774*a+0.2158037573*b, m_=L-0.1055613458*a-0.0638541728*b, s_=L-0.0894841775*a-1.2914855480*b;
  const l=l_**3, m=m_**3, s=s_**3;
  const lin=[4.0767416621*l-3.3077115913*m+0.2309699292*s, -1.2684380046*l+2.6097574011*m-0.3413193965*s, -0.0041960863*l-0.7034186147*m+1.7076147010*s];
  return '#'+lin.map(c=>{ c=Math.max(0,Math.min(1,c)); c=c<=0.0031308?12.92*c:1.055*Math.pow(c,1/2.4)-0.055; return Math.round(c*255).toString(16).padStart(2,'0'); }).join('');
}
function oklchFit(L,C,h){ // reduz o croma até caber no ecrã (sRGB)
  for(let k=0;k<24;k++){ const a=C*Math.cos(h*Math.PI/180), b=C*Math.sin(h*Math.PI/180);
    const l_=L+0.3963377774*a+0.2158037573*b, m_=L-0.1055613458*a-0.0638541728*b, s_=L-0.0894841775*a-1.2914855480*b;
    const l=l_**3, m=m_**3, s=s_**3;
    const r=4.0767416621*l-3.3077115913*m+0.2309699292*s, g=-1.2684380046*l+2.6097574011*m-0.3413193965*s, bb=-0.0041960863*l-0.7034186147*m+1.7076147010*s;
    if(r>=-0.001&&r<=1.001&&g>=-0.001&&g<=1.001&&bb>=-0.001&&bb<=1.001) break; C*=0.92; }
  return oklchHex(L,C,h);
}
// croma do perfil: expressiva 100%, equilibrada ~80%, regular 65% (PROF[v].x vai de 0 a 1)
function cromaPerfil(v){ const x = PROF&&PROF[v] ? PROF[v].x : 0.5; return 0.65 + 0.35*clamp(x,0,1); }
function corVoz(v){ // cor base da voz já com o perfil (chips e legenda)
  if(COR.modo==='unica') return COR.unica;
  const b=baseDe(v); return oklchFit(b.L, b.C*cromaPerfil(v), b.h);
}
function corDe(p,w,cor){ return w.emix && COR.modo!=='unica' && cor!==COL.cream ? corFrase({...p, mix:w.emix, emo:w.emo}) : cor; }
function corFrase(p){
  if(COR.modo==='unica') return COR.unica;
  const b=baseDe(p.v), m=destacar(mixOf(p)); let dL=0, dh=0, cf=0, w=0;
  for(const e in m){ const d=COR_EMO[e]||COR_EMO.neutro; dL+=m[e]*d.dL; dh+=m[e]*d.dh; cf+=m[e]*d.c; w+=m[e]; }
  if(w>0){ dL/=w; dh/=w; cf/=w; } else cf=1;
  const k=Ep(p); // a tinta acompanha o slider de expressividade (0 = cor fixa da voz)
  // tinta escura: o mesmo matiz, a emoção mexe menos na luminosidade para o contraste se manter
  if(p.tinta==='escura') return oklchFit(clamp(0.33 + k*dL*0.5, 0.27, 0.38), 0.75*b.C*cromaPerfil(p.v)*(1+k*(cf-1)), b.h + k*dh*quente(b.h));
  // tinta de papel (cartaz): viva, com luminosidade para se ler sobre branco (4,5:1 ou mais)
  if(p.tinta==='papel') return oklchFit(clamp(0.5 + k*dL*0.5, 0.44, 0.53), b.C*cromaPerfil(p.v)*(1+k*(cf-1)), b.h + k*dh*quente(b.h));
  const L=Math.max(COR_LMIN, Math.min(0.97, b.L + k*dL));
  const C=b.C*cromaPerfil(p.v)*(1+k*(cf-1));
  return oklchFit(L, C, b.h + k*dh*quente(b.h));
}
// sentido "mais quente" do matiz: andar na direção do laranja (~60°)
function quente(h){ const d=((60-h)%360+540)%360-180; return d>=0?1:-1; }


// ---------- Mapeamento voz → eixos ----------
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
// ---------- Perfil de cada voz: MODO DE FALAR, nunca o timbre ----------
// Para cada voz, sobre tudo o que diz:
//   variação do tom (desvio em semitons à volta do tom habitual da própria voz)
//   variação da força (desvio da intensidade das palavras)
//   -> expressividade 0–1: expressiva (Dito Serif), equilibrada (Dito), regular (Dito mais rígido)
//   f = força habitual e r = ritmo habitual, comparados com as outras vozes (peso e inclinação)
// O tom médio (agudo/grave) já não mexe na forma, para não ligar voz aguda a letra frágil.
let PROF = null;
function median(a){ const b=a.filter(x=>x!=null&&isFinite(x)).sort((x,y)=>x-y); if(!b.length) return null; const m=b.length>>1; return b.length%2?b[m]:(b[m-1]+b[m])/2; }
function sd(a){ const b=a.filter(x=>x!=null&&isFinite(x)); if(b.length<2) return null; const mu=b.reduce((x,y)=>x+y,0)/b.length; return Math.sqrt(b.reduce((x,y)=>x+(y-mu)*(y-mu),0)/b.length); }
function computeProfiles(ps){
  const V={};
  ps.forEach(p=>{ const v=V[p.v]||(V[p.v]={tom:[],int:[],rate:[]}); v.rate.push(p.rate);
    p.words.forEach(w=>{ const m=(w.src&&w.src.medidas)||{}; if(m.tom_hz>0) v.tom.push(+m.tom_hz); const ib=m.intensidade_bruta??null; v.int.push(ib!=null?+ib:w.int); }); });
  const ids=Object.keys(V); if(!ids.length) return null;
  const st={}; ids.forEach(k=>{ const v=V[k]; const med=median(v.tom);
    const sdSt = med ? sd(v.tom.map(h=>12*Math.log2(h/med))) : null;
    st[k]={sdSt, sdInt:sd(v.int)||0, int:v.int.reduce((a,x)=>a+x,0)/Math.max(1,v.int.length), rate:v.rate.reduce((a,x)=>a+x,0)/Math.max(1,v.rate.length), tom:med}; });
  const refI=ids.reduce((a,k)=>a+st[k].int,0)/ids.length, refR=ids.reduce((a,k)=>a+st[k].rate,0)/ids.length;
  const out={};
  // expressividade absoluta (limiares por calibrar com os vídeos reais) + parte relativa às outras vozes do vídeo
  const X0={}; ids.forEach(k=>{ const s2=st[k]; X0[k] = s2.sdSt!=null ? 0.55*clamp(s2.sdSt/5,0,1) + 0.45*clamp(s2.sdInt/0.35,0,1) : clamp(s2.sdInt/0.35,0,1); });
  const mx=ids.reduce((a,k)=>a+X0[k],0)/ids.length;
  ids.forEach(k=>{ const s2=st[k];
    const x = clamp(X0[k] + 0.6*(X0[k]-mx), 0, 1);
    const estilo = x>0.62 ? 'expressiva' : x<0.38 ? 'regular' : 'equilibrada';
    const f = ids.length>1 ? clamp((s2.int-refI)/0.15,-1,1) : 0, r = ids.length>1 ? clamp((s2.rate-refR)/0.25,-1,1) : 0;
    const lab=[estilo, f>0.3?'forte':f<-0.3?'suave':null, r>0.3?'rápida':r<-0.3?'pausada':null].filter(Boolean).join(', ');
    out[k]={x,estilo,f,r,lab,tomHz:s2.tom,sdSt:s2.sdSt,sdInt:s2.sdInt}; });
  return out;
}
// ---------- Fluidez (0–20%): fala ligada e sem saltos = letra mais macia, mais "à mão" e a ondular mais ----------
function fluOf(p){
  if(p._flu!=null) return p._flu;
  const ws=p.words; if(!ws.length) return (p._flu=0);
  let gaps=0; for(let i=1;i<ws.length;i++) gaps+=Math.max(0,ws[i].start-ws[i-1].end);
  const dur=Math.max(0.3, ws[ws.length-1].end-ws[0].start);
  const leg=1-clamp(gaps/dur*2.5,0,1), smooth=1-clamp((sd(ws.map(w=>w.int))||0)/0.25,0,1);
  const pf=PROF&&PROF[p.v]; const k = pf ? (pf.estilo==='regular'?0.5:pf.estilo==='expressiva'?1:0.8) : 0.8;
  return (p._flu = 0.2*clamp(0.6*leg+0.4*smooth,0,1)*k);
}
function setProfiles(){ PROF=computeProfiles(phrases); phrases.forEach(p=>{p._flu=null;}); if(typeof renderChips==='function') renderChips(); }
const lerp=(a,b,k)=>a+(b-a)*k;
const Ep = p => p ? AJ(p).expressividade : AJ0.expressividade;

// v38: o perfil diz quanto a voz varia; uma voz regular fica com menos contraste (Dito contido)
function kPerfil(p){ const pf=PROF&&PROF[p.v]; return !pf ? 1 : pf.estilo==='regular' ? 0.7 : pf.estilo==='expressiva' ? 1 : 0.85; }
// a fonte escolhida à mão ganha; sem escolha, o modo de falar decide entre a Dito e a Dito Serif
const fonteDe = p => { const k=AJ(p).fonte; return eFonte(k) ? k : PROF && PROF[p.v] && PROF[p.v].estilo==='expressiva' ? 'serif' : 'dito'; };
function letterStyle(p, w, li, mode){
  const aj = AJ(p), e = aj.expressividade*kPerfil(p), eI = e*aj.intensidade, eR = e*aj.ritmo, eE = e*aj.emocao, eM = e*aj.melodia;
  const ri = clamp(0.5 + (w.rel??(w.int-0.5)), 0, 1);
  const fonte = mode.profile ? fonteDe(p) : 'dito';
  const poster = mode.id==='cartaz', liq = mode.id==='liquido';
  // o slider da Emoção também conta aqui: a zero, a raiva não engrossa nada (com 1 ou mais, tudo como antes)
  // sem raiva, o peso máximo é mais baixo e a força mostra-se sobretudo no tamanho
  const preto = Math.min(1,1.4*(mixForma(p,w).raiva||0)*Math.min(1,aj.emocao)), topo = lerp(fonte==='serif'?720:800, 1000, preto);
  // cartaz: contraste extremo (fina a black); líquido: sempre cheio, para as letras se poderem fundir
  let wght = poster ? lerp(430, ri<0.5 ? lerp(160,430,ri*2) : lerp(430,topo,(ri-0.5)*2), eI) : 430 + (ri-0.5)*2*420*eI;
  let wdth = 100 + (0.5-p.rate)*2*50*eR; // v38: largura = ritmo (±50)
  let ANGL = 0, YTUC = 712, YTLC = 514, GRAD = 0, XOPQ = 96, YOPQ = 79, slnt = 0;
  let scaleY = 1; // v38: a intensidade já não mexe na altura (Lupton: um sinal por nível); altura = emoção
  let track = clamp((0.5-p.rate)*0.14*eR, -0.01, 0.12);
  // EMOÇÕES: cada uma é um conjunto de desvios dos eixos; a frase soma-os pesados pela mistura (ex.: 65% raiva + 35% medo)
  const MX = mixForma(p,w), A_ = k=>(MX[k]||0)*eE;
  let etrack = 0;
  const serif = fonte!=='dito', semAlturas = fonte==='serif', ligada = !!FONTES[fonte].ligada; // só a Dito Serif não tem eixos de altura (YTUC/YTLC): nela, a altura traduz-se em escala
  let ROND0 = 0, WOBL0 = 0, slnt0 = 0;
  // 28 dez: receitas mais fortes, cada emoção com um sinal só dela: raiva = cantos, alegria = redonda e dançante, tristeza = baixa e leve,
  // medo = fina e inclinada, surpresa = larga e aberta, nojo = estreita, de cantos cortados e letras afastadas
  let WOBLa = 0, rot = 0;
  { const a=A_('alegria');  YTUC += 62*a; YTLC += 90*a; wdth += 32*a; wght += 90*a; etrack += .03*a; rot = (li%2?1:-1)*(/\p{Lu}{2,}/u.test(w.text)?0.6:1)*(3+2.5*rnd(li*2.7+[...w.text].length))*Math.min(a,1.2); ROND0 += 110*a; WOBLa = 50*a; }
  { const a=A_('tristeza'); YTUC -= 184*a; YTLC -= 98*a; wght -= 230*a; wdth -= 12*a; ROND0 += 60*a; if(semAlturas) scaleY -= 0.26*Math.min(a,1.2); } // baixa, leve e macia (no Serif, sem eixos de altura, baixa pela escala)
  { const a=A_('raiva');    ANGL += 125*a; GRAD += 150*a; XOPQ += 79*a; wght += 210*a; wdth += 8*a; etrack -= .02*a; } // angulosa, hastes grossas, apertada
  { const a=A_('medo');     YOPQ -= 47*a; wght -= 190*a; wdth -= 25*a; slnt0 -= 9*a; WOBL0 += 20*a; etrack += (.012 + (rnd(li*7.3+[...w.text].length)-.5)*.04)*a; } // traços finos, estreita e inclinada, espaçamento irregular
  { const a=A_('surpresa'); wdth += 85*a; YTUC += 60*a; YTLC += 60*a; wght -= 130*a; XOPQ -= 35*a; if(semAlturas) scaleY += 0.2*Math.min(a,1.2); etrack += .04*a; }        // estala aberta: larga e alta
  { const a=A_('nojo');     wdth -= 62*a; YTLC -= 60*a; wght += 90*a; ANGL += 90*a; etrack += .07*a; } // contraída, cantos cortados, letras afastadas
  ANGL = Math.min(100,ANGL);
  if(mode.profile){
    const pf = PROF && PROF[p.v];
    if(pf){ // modo de falar: força habitual -> peso; ritmo habitual -> inclinação; regular = mais contido
      wght += 60*pf.f*e; slnt = -7*Math.max(0,pf.r)*e;
    } else if(p.v==='A'){ wdth += 22*e; wght += 70*e; }
    else { wdth -= 22*e; wght -= 70*e; YTUC += 40*e; slnt = -7*e; }
  }
  slnt = Math.max(-13, slnt+slnt0);
  if(li===w.hold){ wdth = lerp(wdth,151,Math.min(1,e*1.3)); }
  if(poster){ track = clamp(track*0.4 - 0.015*e + etrack, -0.03, 0.08); } // v38: a força já não mexe na largura (largura = ritmo)
  if(FONTES[fonte].derivada) track = Math.max(track, fonte==='mao' ? .035 : .008); // nestas, as letras pretas já vêm juntas: mais apertadas do que isto, tocavam-se
  if(ligada){ track = 0; rot = 0; } // manuscrita ligada: letras afastadas ou rodadas uma a uma desfaziam as ligações
  YTLC = clamp(YTLC,416,570);
  wght = clamp(wght, poster?140:300, lerp(topo+20,1000,preto)); // piso de legibilidade; o preto cheio é só da raiva
  YOPQ = Math.max(YOPQ,50); XOPQ = clamp(XOPQ,40,175); wdth = clamp(wdth,25,151); YTUC = clamp(YTUC,528,760);
  const F = aj.fluidez ?? fluOf(p); // 0–0.2
  // Macio: fluidez + tristeza (a raiva anula). Mão: fluidez + medo, até 20; o vibrato de uma nota segurada pode levar
  // a Mão até 35, só em pesos médios (≥500), onde não parte hastes (decisão do Luís, 2 dez)
  const ROND = clamp(100*F + ROND0, 0, 100)*Math.max(0,1-A_('raiva')-A_('nojo'));
  let WOBL = clamp(100*F + WOBL0 + WOBLa, 0, WOBLa>0 && wght>=500 ? 35 : 20)*Math.max(0,1-A_('raiva')-A_('nojo')); // a regra de 2 dez também vale para a alegria
  const vt = w.src && w.src.medidas ? +w.src.medidas.variacao_tom_st : NaN, dur = w.end-w.start;
  if(isFinite(vt) && dur>=0.45){ const vib = clamp((vt-4)/6,0,1)*clamp((dur-0.45)/0.5,0,1)*eM; WOBL = Math.max(WOBL, vib*(wght>=500?35:20)); }
  const ax={wght,wdth,YTUC,YTLC,GRAD,XOPQ,YOPQ,slnt,ANGL,ROND,WOBL,serif,fonte};
  return {ax, fvs:fvsOf(ax), scaleY:clamp(scaleY,.6,1.45), track, cap:semAlturas?0.7:YTUC/1000, serif, semAlturas, ligada, rot};
}
function fvsOf(a){
  if(a.fonte && FONTES[a.fonte].derivada) // sem GRAD: o soco e a raiva engrossam pelo peso. O browser corta no limite de cada fonte
    return `"wght" ${clamp(a.wght+a.GRAD*0.8,100,900).toFixed(0)},"wdth" ${clamp(a.wdth,62,150).toFixed(1)},"YTUC" ${(a.YTUC??712).toFixed(0)},"YTLC" ${(a.YTLC??514).toFixed(0)},"slnt" ${clamp(a.slnt,-15,0).toFixed(1)},"ANGL" ${a.ANGL.toFixed(0)},"ROND" ${(a.ROND??0).toFixed(0)},"WOBL" ${(a.WOBL??0).toFixed(0)}`;
  if(a.serif){ // Dito Serif: wdth 50–150, wght 100–900, GRAD −50..100 (os outros eixos não existem)
    return `"wght" ${clamp(a.wght,100,900).toFixed(0)},"wdth" ${clamp(a.wdth,50,150).toFixed(1)},"GRAD" ${clamp(a.GRAD,-50,100).toFixed(0)},"slnt" ${clamp(a.slnt,-15,0).toFixed(1)},"opsz" ${(a.opsz??144).toFixed(0)},"ANGL" ${a.ANGL.toFixed(0)},"ROND" ${(a.ROND??0).toFixed(0)},"WOBL" ${(a.WOBL??0).toFixed(0)}`;
  }
  return `"wght" ${a.wght.toFixed(0)},"wdth" ${a.wdth.toFixed(1)},"YTUC" ${a.YTUC.toFixed(0)},"YTLC" ${a.YTLC.toFixed(0)},"GRAD" ${a.GRAD.toFixed(0)},"XOPQ" ${a.XOPQ.toFixed(0)},"YOPQ" ${a.YOPQ.toFixed(0)},"slnt" ${clamp(a.slnt,-15,0).toFixed(1)},"opsz" ${(a.opsz??144).toFixed(0)},"ANGL" ${a.ANGL.toFixed(0)},"ROND" ${(a.ROND??0).toFixed(0)},"WOBL" ${(a.WOBL??0).toFixed(0)}`;
}
// estado "líquido": de onde as letras nascem e para onde se dissolvem
const SEED={wght:120,wdth:30,YTUC:640,YTLC:470,GRAD:0,XOPQ:60,YOPQ:50,slnt:0,ANGL:0};
// as letras de uma palavra acabam de entrar enquanto ela é dita (sincronização ≤0,2 s): palavra comprida dita depressa = letras mais seguidas
const stgW=(w,base)=>Math.min(base, Math.max(0.008,(w.end-w.start)*0.7/Math.max(1,[...w.text].length-1)));
function mixAx(a,b,k){ const o={}; for(const key in a) o[key]= !(key in b) ? a[key] : typeof a[key]==='number' ? a[key]+(b[key]-a[key])*k : b[key]; return o; } // a fonte é a da letra que fica
// ---------- Legibilidade ----------
// espessura da haste (em) da Dito por tamanho ótico × peso (medida com fontTools, wdth 100)
const STEM_O=[8,14,24,36,72,144], STEM_W=[100,140,200,300,400,600,1000];
const STEM={8:[.0522,.0582,.0671,.0819,.0967,.1206,.1685],14:[.0459,.0519,.0609,.0758,.0908,.1271,.1997],24:[.0367,.0428,.0519,.067,.0822,.1278,.2191],
  36:[.0257,.0319,.0411,.0565,.0718,.1287,.2425],72:[.0118,.018,.0274,.0431,.0587,.1298,.2721],144:[.0049,.0112,.0207,.0365,.0522,.1304,.2866]};
function stemEm(op,w){
  const row=o=>{ const r=STEM[o]; let i=STEM_W.findIndex(x=>x>=w); if(i<=0) i=1; const k=(w-STEM_W[i-1])/(STEM_W[i]-STEM_W[i-1]); return r[i-1]+(r[i]-r[i-1])*k; };
  let j=STEM_O.findIndex(x=>x>=op); if(j<=0) return row(8); const a=STEM_O[j-1], b=STEM_O[j], k=(op-a)/(b-a); return row(a)+(row(b)-row(a))*k; }
// tamanho ótico como se o palco fosse um ecrã de telemóvel (360 px): letra pequena = desenho de texto, letra grande = desenho de título
const opszOf=(fs,SW)=>clamp(fs/SW*360*0.75, 8, 144);
// garante que nenhuma letra fica num fio: haste mínima ≈ 0,38% da largura do palco; letra pequena não pode ser também muito estreita
function legib(ax, fs, SW){
  if(!SW) return ax;
  const o={...ax}; o.opsz=opszOf(fs,SW);
  const minPx=SW*0.0038; let w=o.wght; const haste=o.fonte&&FONTES[o.fonte].derivada ? x=>hasteDe(o.fonte,x) : x=>stemEm(o.opsz,x);
  while(w<1000 && haste(w)*fs<minPx) w+=10; o.wght=Math.min(1000,w);
  o.wdth=Math.max(o.wdth, lerp(60,25,clamp((fs/SW-0.06)/0.08,0,1)), o.wght>=850 ? 40 : 25);
  return o; }
// tinta real de cada letra acima/abaixo da linha de base (em), para as linhas não se tocarem
function inkEm(ch, ax){
  const T=ax.fonte&&FONTES[ax.fonte].tinta;
  const dM=((ax.YTUC??712)-712)/1000, dx=((ax.YTLC??514)-514)/1000; // a tinta sobe e desce com os eixos de altura
  if(T) return [/[ÀÁÂÃÄÈÉÊÌÍÎÒÓÔÕÚÙÛÑ]/.test(ch)?T.MA+dM : /[A-ZÇÆŒ]/.test(ch)?T.M+dM : /[0-9?!%&@#ß]/.test(ch)?T.M : /[àáâãäèéêìíîòóôõúùûñ]/.test(ch)?T.ma+dx : /[bdfhklt'"’“”(){}\[\]\/|]/.test(ch)?T.asc : /[ij]/.test(ch)?T.ij+dx : /[.,…_]/.test(ch)?0.15 : /[-–—~+=*]/.test(ch)?0.45 : T.x+dx,
    /[gjpqyçQÇ,;(){}\[\]]/.test(ch)?T.desc:0];
  let up, dn=0; if(ax.serif) ax={...ax, YTUC:710, YTLC:560};
  if(/[ÀÁÂÃÄÈÉÊÌÍÎÒÓÔÕÚÙÛÑ]/.test(ch)) up=ax.YTUC/1000+0.23;
  else if(/[A-Z0-9?!%&@#ÇßÆŒ]/.test(ch)) up=ax.YTUC/1000+0.01;
  else if(/[àáâãäèéêìíîòóôõúùûñ]/.test(ch)) up=ax.YTLC/1000+0.24;
  else if(/[bdfhklt'"’“”(){}\[\]\/|]/.test(ch)) up=0.76;
  else if(/[ij]/.test(ch)) up=ax.YTLC/1000+0.2;
  else if(/[.,;:…_]/.test(ch)) up=/[:;]/.test(ch)?ax.YTLC/1000:0.12;
  else if(/[-–—~+=*]/.test(ch)) up=0.45;
  else up=ax.YTLC/1000+0.01;
  if(/[gjpqyçQ]/.test(ch)) dn=0.25; else if(/[,;(){}\[\]Ç]/.test(ch)) dn=0.15;
  return [up, dn]; }
// depois de dispor as linhas: (1) afastar só onde a tinta de duas linhas se tocaria; (2) se o bloco sair do palco, encolhê-lo e trazê-lo para dentro
// coluna da posição: l = encostada à esquerda, c = centrada, r = encostada à direita
function alinhar(div, anchor, SW, pad){
  if(anchor[1]==='c'){ div.style.left=(SW/2)+'px'; div.style.transform='translateX(-50%)'; }
  else if(anchor[1]==='l'){ div.style.left=pad+'px'; }
  else { div.style.right=pad+'px'; }
}
function settleLines(st, lines, anchor, SW, SH, p){
  const sr=st.el.getBoundingClientRect();
  const ink=L=>{ const bl=parseFloat(L.div.style.top)+L.h; return L.ls.filter(o=>o.el.textContent.trim()).map(o=>{ const r=o.el.getBoundingClientRect(), [u,d]=inkEm(o.el.textContent,o.ax), [ya,yb]=p?percursoY(st,p,o):[0,0];
    return {x0:r.left-sr.left, x1:r.right-sr.left, y0:bl-o.fs*o.scaleY*u+ya, y1:bl+o.fs*o.scaleY*d+yb, fs:o.fs}; }); };
  let moved=0;
  for(let i=1;i<lines.length;i++){
    const A=ink(lines[i-1]), B=ink(lines[i]); let need=0;
    A.forEach(a=>B.forEach(b=>{ if(Math.min(a.x1,b.x1)-Math.max(a.x0,b.x0)>1) need=Math.max(need, a.y1-b.y0 + 0.08*Math.max(a.fs,b.fs)); }));
    if(need>0){ moved+=need; for(let j=i;j<lines.length;j++) lines[j].div.style.top=(parseFloat(lines[j].div.style.top)+need)+'px'; }
  }
  if(moved && anchor[0]!=='t'){ const up=anchor[0]==='m'?moved/2:moved; lines.forEach(L=>{ L.div.style.top=(parseFloat(L.div.style.top)-up)+'px'; }); }
  const all=lines.flatMap(ink); if(!all.length) return;
  const x0=Math.min(...all.map(b=>b.x0)), x1=Math.max(...all.map(b=>b.x1)), y0=Math.min(...all.map(b=>b.y0)), y1=Math.max(...all.map(b=>b.y1));
  
  const U_=stU(SW,SH); const mB=U_*0.045, mT=mB; // o movimento já conta em y0 e y1
  const m=U_*0.045, k=Math.min(1,(SW-2*m)/(x1-x0),(SH-mT-mB)/(y1-y0));
  const nx=clamp(k*x0, m, SW-m-k*(x1-x0)), ny=clamp(k*y0, mT, SH-mB-k*(y1-y0));
  const dx=nx-k*x0, dy=ny-k*y0;
  if(k<0.999 || Math.abs(dx)>0.5 || Math.abs(dy)>0.5){ st.block.style.transformOrigin='0 0'; st.block.style.transform=`translate(${dx.toFixed(2)}px,${dy.toFixed(2)}px) scale(${k.toFixed(4)})`; }
}

// ---------- Depois da v40 (28 dez) ----------
// 1. Hierarquia: o que é dito com mais força nunca fica mais pequeno do que o que é dito com menos.
// Uma linha larga de mais condensa primeiro a letra (eixo wdth, até 60) e só depois encolhe.
const WDTH_MIN=60, larguraMin=(p,w)=>WDTH_MIN+28*Math.min(1,mixForma(p,w).surpresa||0); // a surpresa continua larga e perde antes no corpo
function condensar(p, L, lim){
  const w0=L.ls.map(o=>o.wdthQuer=o.ax.wdth), wm=L.ls.map(o=>larguraMin(p,o.w));
  const por=q=>{ L.ls.forEach((o,i)=>{ o.ax=o.ax0={...o.ax, wdth: w0[i]<=wm[i] ? w0[i] : lerp(w0[i],wm[i],q)}; o.el.style.fontVariationSettings=fvsOf(o.ax); }); return L.div.getBoundingClientRect().width; };
  if(por(1)<=lim){ let lo=0, hi=1; for(let k=0;k<7;k++){ const q=(lo+hi)/2; if(por(q)<=lim) hi=q; else lo=q; } por(hi); }
  L.w=L.div.getBoundingClientRect().width;
}
// Se mesmo assim uma palavra forte ficou menor do que uma mais fraca, a mais fraca desce até 90% do tamanho da forte.
// Diferenças de força até 0,05 não contam; os momentos calmos são destacados de propósito e ficam de fora.
function hierarquia(p, lines){
  if(isCalm(p)) return;
  const ws=lines.flatMap(L=>L.wl.map(x=>({x, w:x.w, ls:L.ls.filter(o=>o.w===x.w)}))).filter(e=>e.ls.length && !(e.w.momento && e.w.mtipo==='calmo'));
  ws.forEach(e=>{ e.f=e.w.int+(e.w.momento?2:0); e.fs=e.ls[0].fs; });
  ws.sort((a,b)=>b.f-a.f);
  ws.forEach((q,i)=>{
    let max=Infinity; for(let j=0;j<i;j++){ const d=q.f, l=ws[j], dif=l.f-d; if(dif>0.05 && q.fs>l.fs) max=Math.min(max, l.fs*lerp(1,0.9,clamp((dif-0.05)/0.15,0,1))); }
    if(max>=q.fs) return;
    const k=max/q.fs; q.fs=max; q.ls.forEach(o=>{ o.fs*=k; o.el.style.fontSize=o.fs+'px'; });
    if(q.x.gap){ q.x.gap.fs*=k; q.x.gap.el.style.fontSize=q.x.gap.fs+'px'; }
  });
}
// 2. As linhas não se tocam: o movimento vertical de cada letra (tom, emoção, onda) conta para o espaço entre linhas.
// Devolve o ponto mais alto e o mais baixo a que a letra vai, em px a partir da linha de base.
function melDe(p,o){ const md=o.w.src&&o.w.src.medidas, hz=md?+md.tom_hz:0, ref=PROF&&PROF[p.v]?PROF[p.v].tomHz:null;
  return hz>0 && ref>0 ? clamp(12*Math.log2(hz/ref)/6,-1,1) : 0; }
// Numa frase que junta duas falas da mesma voz (juntarPausas), cada palavra guarda a emoção da sua fala.
function mixDe(p,w){ return (w&&w.emix) || mixOf(p); }
// A mistura que se desenha: medo e tristeza são as duas leves e, a 60/40, quase não se distinguiam. Entre elas a mais forte
// pesa mais (decisão do Luís, 31 dez). O peso das duas somado, as outras emoções e as percentagens mostradas não mudam.
function mixForma(p,w){ return destacar(mixDe(p,w)); }
function picoSurpresa(p){ let k=-1; p.words.forEach((w,i)=>{ if(mixForma(p,w).surpresa && (k<0 || w.int>p.words[k].int)) k=i; }); return k; }
// tristeza: cada palavra descai para o fim (até 11% do corpo)
function descai(o){ const n=[...o.w.text].length; return n>2 ? 0.11*Math.pow((o.li||0)/(n-1),1.6) : 0; }
function percursoY(st,p,o){
  const MX=mixForma(p,o.w), W=k=>MX[k]||0, calmP=isCalm(p), fillP=p.momento&&!calmP, u=o.fs*Ep(p), wi=p.words.indexOf(o.w), wC=o.w.momento&&o.w.mtipo==='calmo'&&!fillP;
  let fixo=0, sobe=0, desce=0;
  if(W('alegria')){ fixo+=((rnd(o.i*3.1)-.5)*0.07-Math.min(wi*0.02,0.08))*W('alegria'); sobe+=0.17*W('alegria'); desce+=0.03*W('alegria'); }
  if(W('tristeza')){ fixo+=(fillP?0:Math.min(wi*0.035,0.14))*W('tristeza') + descai(o)*W('tristeza'); desce+=0.06*W('tristeza'); }
  if(W('medo')) fixo+=(rnd(o.i*5.7)-.5)*0.05*W('medo');
  if(W('surpresa')){ const pk=picoSurpresa(p); sobe+=(0.05+(wi===pk&&!fillP?0.13:0))*W('surpresa'); }
  const mel=melDe(p,o); if(mel>0) sobe+=0.1*mel; else desce-=0.04*mel;
  if(wC) sobe+=0.03;
  if(st.mode.wave && !calmP && !wC){ const a=0.018*(1+0.5*W('alegria')-0.3*W('tristeza')-0.3*W('nojo'))*(0.6+2*fluOf(p)); sobe+=a; desce+=a; }
  return [(Math.min(0,fixo)-sobe)*u, (Math.max(0,fixo)+desce)*u]; // enquanto a palavra entra, o desvio fixo ainda não conta
}

function breakLines(words){
  // linhas equilibradas pelo nº de letras (bloco perto de 4:5); palavras curtas juntam-se às vizinhas
  const n = w=>[...w.text].length;
  const total = words.reduce((a,w)=>a+n(w),0) + Math.max(0,words.length-1);
  const nLines = clamp(Math.round(Math.sqrt(total/4)),1,words.length);
  const target = total/nLines;
  const lines=[]; let cur=null, len=0;
  words.forEach(w=>{
    const l=n(w);
    if(cur && (len+1+l <= target*1.2 || len < target*0.5)){ cur.words.push(w); len+=1+l; }
    else { cur={words:[w]}; lines.push(cur); len=l; }
  });
  // uma palavra curta sozinha no fim junta-se à linha anterior
  if(lines.length>1){ const L=lines[lines.length-1]; if(L.words.length===1 && n(L.words[0])<=4){ lines[lines.length-2].words.push(...L.words); lines.pop(); } }
  return lines;
}

// ---------- Pares ----------
// cada letra é um elemento à parte (tem os seus eixos), por isso o browser não junta os pares (AV, To, r.): lê-se da fonte o acerto de cada par e soma-se ao espaço
const PARES=new Map(); let medidor=null;
function parEm(a,b,ax){
  const ref={...ax, wght:Math.round(ax.wght/100)*100, wdth:Math.round(ax.wdth/12.5)*12.5, YTUC:712, YTLC:514, GRAD:0, XOPQ:96, YOPQ:79, slnt:0, opsz:Math.round((ax.opsz??144)/24)*24, ANGL:0, ROND:0, WOBL:0}, fvs=fvsOf(ref), k=ax.fonte+a+b+fvs;
  if(PARES.has(k)) return PARES.get(k);
  if(!medidor){ medidor=document.createElement('div'); medidor.style.cssText='position:fixed;left:0;top:0;visibility:hidden;pointer-events:none;contain:layout style;white-space:pre;font-size:200px;line-height:1;font-variant-ligatures:none'; medidor.innerHTML='<span></span><span style="font-kerning:none"></span>'; medidor.setAttribute('aria-hidden','true'); medidor.firstChild.style.fontKerning='normal'; }
  if(!medidor.isConnected) document.body.appendChild(medidor);
  medidor.style.fontFamily=FONTES[ax.fonte||'dito'].familia; medidor.style.fontVariationSettings=fvs; const [x,y]=medidor.children; x.textContent=y.textContent=a+b;
  const v=clamp((x.getBoundingClientRect().width-y.getBoundingClientRect().width)/200,-0.16,0.06); PARES.set(k,v); return v;
}
/** [letra, acerto em em] para cada letra seguida de outra na mesma palavra; no meio de dois desenhos diferentes, o acerto é o médio. O hífen não se encosta: perdia-se na letra */
function paresDe(ls){
  const r=[]; for(let i=0;i+1<ls.length;i++){ const a=ls[i], b=ls[i+1]; if(a.ax.fonte!==b.ax.fonte) continue; const t=[a.el.textContent,b.el.textContent]; if([...t[0]].length!==1||[...t[1]].length!==1) continue; let k=parEm(t[0],t[1],{...a.ax, wght:(a.ax.wght+b.ax.wght)/2, wdth:(a.ax.wdth+b.ax.wdth)/2}); if(/[-–—]/.test(t[0]+t[1])) k=Math.max(k,/\p{Lu}/u.test(t[0]+t[1])?-.03:0)+(FONTES[a.ax.fonte].ligada?.05:0); if(Math.abs(k)>.001) r.push([a,k]); }
  return r; }

// baseline do Roboto Flex numa caixa de line-height 1
const BASES = {};
function measureBaseline(){ MODES.forEach(m=>{ BASES[m.font]=measureBase1(m.font); }); BASES['Dito Serif']=measureBase1('Dito Serif'); }
// as derivadas foram feitas com as medidas verticais da Dito: a linha de base é a mesma, e não é preciso tê-las carregadas
const baseDaFonte=k=>BASES[k==='serif'?'Dito Serif':'Dito'];
function measureBase1(font){
  const o=document.createElement('span');
  o.style.cssText=`position:absolute;visibility:hidden;font:100px "${font}";line-height:1;display:inline-block`;
  o.textContent='H'; const m=document.createElement('span');
  m.style.cssText='display:inline-block;width:0;height:0;vertical-align:baseline';
  o.appendChild(m); document.body.appendChild(o);
  const B = (m.getBoundingClientRect().top - o.getBoundingClientRect().top)/100;
  o.remove(); return B;
}


// unidade de tamanho do palco: em 4:5 é a largura; noutras proporções mantém a área de leitura
const stU=(SW,SH)=>Math.sqrt(SW*SH*0.8);
// ---------- Efeitos 8 dez (v40) ----------
const FXk = (p,k) => p ? AJ(p).efeitos[k] : AJ0.efeitos[k];
// sussurro (v40e): vem do .json — campo `sussurro` (0–1 ou true/false) na frase ou nas palavras.
// O caderno propõe (sopro: voz sem tom + ruído/HNR baixo + volume baixo) e o designer corrige.
const fxSusV=x=>x===true?1:x===false||x==null?0:clamp(+x||0,0,1);
function fxSus(p){ if(!p) return 0; if(p._sus!==undefined) return p._sus;
  let q=fxSusV(p.src&&p.src.sussurro);
  if(!q){ const ws=p.words.map(w=>fxSusV(w.src&&w.src.sussurro)); q=ws.reduce((a,b)=>a+b,0)/Math.max(1,ws.length); }
  if(p.momento && !isCalm(p)) q=0; p._sus=q; return q; }
let FXMU=null, FXMUref=null;
function fxMu(v){ if(FXMUref!==phrases){ FXMU={}; const n={}; phrases.forEach(p=>p.words.forEach(w=>{ FXMU[p.v]=(FXMU[p.v]||0)+w.int; n[p.v]=(n[p.v]||0)+1; })); for(const k in FXMU) FXMU[k]/=n[k]; FXMUref=phrases; } return FXMU[v]??0.5; }
const fxNz=t=>String(t||'').toLowerCase().replace(/[^\p{L}\p{N}']/gu,'');
function fxPrefix(a,b){ if(!a||!b||a.v!==b.v||b.start-a.end>6) return 0; let k=0; while(k<b.words.length-1&&k<a.words.length&&fxNz(b.words[k].raw||b.words[k].text)===fxNz(a.words[k].raw||a.words[k].text)) k++; return k>=2?k:0; }
function fxWordC(st,w){ st._wc=st._wc||new Map(); let c=st._wc.get(w); if(!c){ const ls=st.letters.filter(o=>o.w===w); if(!ls.length) return null; c={x:ls.reduce((a,o)=>a+o.cx,0)/ls.length, y:ls.reduce((a,o)=>a+o.cy,0)/ls.length}; st._wc.set(w,c); } return c; }
function fxMassa(st,p,o,tt,SW){ // deslocamento da letra o pelas palavras fortes já ditas
  const kM=FXk(p,'massa'); if(!(kM>0)) return [0,0]; const thr=Math.max(0.6, fxMu(p.v)+0.18); let dx=0, dy=0;
  if(tt<o.w.start) return [0,0];
  for(const w of p.words){ if(w===o.w || w.int<thr) continue; const dt=tt-w.start; if(dt<0||dt>1.6||o.w.start>w.start) continue;
    const c=fxWordC(st,w); if(!c) continue; let vx=o.cx-c.x, vy=(o.cy-c.y)*1.4; const d=Math.hypot(vx,vy)||1; vx/=d; vy/=d;
    const S=SW*clamp(0.035+0.12*(w.int-thr),0.035,0.07); const amp=S/(1+d/(SW*0.22))*Math.exp(-dt*7)*Math.sin(dt*15)*kM; dx+=vx*amp; dy+=vy*amp; }
  return [dx,dy]; }

// ---------- Palcos ----------
const stages = MODES.map(mode=>{
  palco.classList.add('stage'); palco.innerHTML='<div class="goo"><div class="block"></div></div>';
  const st={mode, el:palco, wrap:palco.querySelector('.goo'), block:palco.querySelector('.block'), cur:-1, letters:[], out:null, mt:null};
  new ResizeObserver(()=>{ if(st.cur>=0) layout(st, phrases[st.cur]); }).observe(st.el);
  return st;
});

function renderChips(){}
setProfiles(); // perfis pelo modo de falar também na cena de exemplo
// um momento só toma conta do ecrã se for dito com força; um momento calmo fica no tamanho normal
// momento forte enche o ecrã; momento calmo esvazia-o (pequeno, leve); ambos ficam na posição de quem fala
function layout(st, p){ p.tinta=COR.tinta==='escura'||COR.tinta==='papel'?COR.tinta:null; if(p.momento && !isCalm(p)) layoutFill(st,p); else layoutSpeech(st,p); tintar(st,p); }
// Decide a tinta com as linhas já no sítio. Sem resposta (vídeo por ver, ou nenhum), fica a clara.
function tintar(st, p){
  if(COR.modo==='unica' || COR.tinta!=='auto' || !opcoes.tintaDe || !st.mode.color || !st.letters.length) return;
  const divs=[...new Set(st.letters.map(o=>o.el.parentNode))], sr=st.el.getBoundingClientRect();
  const caixas=divs.map(d=>{ const r=d.getBoundingClientRect(); return {x:(r.left-sr.left)/sr.width, y:(r.top-sr.top)/sr.height, w:r.width/sr.width, h:r.height/sr.height}; });
  const r=opcoes.tintaDe({p, caixas, clara:corFrase({...p,tinta:null}), escura:corFrase({...p,tinta:'escura'})})||{}, tinta=r.escura?'escura':null;
  // a sombra é do bloco inteiro: letra a letra, a de uma caía em cima da anterior
  const u=stU(sr.width,sr.height), S=r.sombra||0, sb=(raio,a)=>`drop-shadow(0 0 ${(u*raio).toFixed(2)}px rgba(12,10,8,${(a*S).toFixed(2)}))`;
  st.block.style.filter = S ? [sb(0.004,0.95), sb(0.008,0.85), sb(0.025,0.6)].join(' ') : '';
  if(tinta===p.tinta) return;
  p.tinta=tinta; const cor=corFrase(p);
  divs.forEach(d=>{ d.style.color=cor; });
  st.letters.forEach(o=>{ o.col=corDe(p,o.w,cor); o.el.style.color=o.col===cor?'':o.col; });
}

// Falas normais: o tamanho vem da voz. Tamanho de leitura fixo; cada palavra cresce ou encolhe
// conforme está acima ou abaixo da média da sua voz. A caixa é só um limite (encolhe, nunca estica).
function layoutSpeech(st, p, rs=1){
  const mode=st.mode, block=st.block;
  block.innerHTML=''; st.letters=[]; block.style.transform='';
  const SW=st.el.clientWidth, SH=st.el.clientHeight; if(!SW) return;
  const U=stU(SW,SH), pad=U*0.07, W=SW-2*pad, H=SH-2*pad;
  // quanto da caixa a frase pode ocupar depende de quão forte é dita: um grito enche o ecrã, uma fala calma fica pequena
  const mInt = p.words.reduce((a,w)=>a+w.int,0)/p.words.length;
  const lvl = clamp((mInt-0.35)/0.5, 0, 1);
  const SUS=fxSus(p)*FXk(p,'sussurro');
  const Wmax=Math.min(W,H*1.25)*(mode.pos?lerp(0.7,1,lvl):1), Hmax=H*(mode.pos?lerp(0.35,0.92,lvl):1)*(1+0.4*SUS);
  const color = mode.color ? corFrase(p) : COL.cream;
  const calm = isCalm(p);
  const R = rs*(calm ? U*0.085 : U*0.1*lerp(1, 1.9, lvl*Ep(p))); // tamanho de leitura: sobe com a força da frase inteira
  const C = lerp(0.1, 1.5, Ep(p))*AJ(p).intensidade;       // expressividade = contraste entre tamanhos
  const momF = w=>w.momento && !calm && w.mtipo!=='calmo', momC = w=>w.momento && !calm && w.mtipo==='calmo';
  const sizeOf0 = w=>momF(w) ? clamp(1.9 + Math.max(0,w.rel)*C*0.6, 1.7, 2.6) : momC(w) ? 1.15 : clamp(1 + w.rel*C, 0.75, 2.2);
  const sizeOf = w=>{ const z=sizeOf0(w); return SUS>0 ? lerp(z, Math.max(z,1), SUS) : z; }; // sussurro não encolhe
  const stagger = calm ? 0.07 : lerp(0.06,0.012,p.rate);
  const lines=[]; let cur=null;
  const BASE = BASES[mode.font]||0.8;
  const newLine=(after)=>{ const div=document.createElement('div'); div.className='line'; div.style.color=color; div.style.fontFamily=`"${mode.font}"`;
    if(after) after.div.after(div); else block.appendChild(div); const L={div, ls:[], gaps:[], words:0, wl:[]};
    if(after) lines.splice(lines.indexOf(after)+1,0,L); else { lines.push(L); cur=L; } return L; };
  const mkGap=(fs,tr)=>{ const g=document.createElement('span'); g.className='gap'; g.style.fontSize=fs+'px'; g.style.width=`${(0.22+1.6*(tr||0)).toFixed(3)}em`; return g; };
  // passa as últimas k palavras da linha A para o início da linha B (quebras pelo sentido, viúvas)
  const moveTail=(A,B,k)=>{
    if(k<=0 || k>=A.wl.length) return false;
    const wlM=A.wl.splice(A.wl.length-k), first=wlM[0];
    const i0=A.ls.findIndex(o=>o.w===first.w);
    if(first.gap){ first.gap.el.remove(); A.gaps.splice(A.gaps.indexOf(first.gap),1); first.gap=null; }
    const nodes=[]; for(let n=A.ls[i0].el; n; n=n.nextSibling) nodes.push(n);
    const movedLs=A.ls.splice(i0), movedGaps=wlM.slice(1).map(x=>x.gap).filter(Boolean);
    A.gaps=A.gaps.filter(G=>!movedGaps.includes(G));
    const frag=document.createDocumentFragment(); nodes.forEach(n=>frag.appendChild(n));
    if(B.wl.length){ const b0=B.wl[0], fsb=B.ls.find(o=>o.w===b0.w).fs; const gEl=mkGap(fsb,0); frag.appendChild(gEl); b0.gap={el:gEl,fs:fsb}; B.gaps.unshift(b0.gap); }
    B.div.insertBefore(frag, B.div.firstChild);
    B.ls=movedLs.concat(B.ls); B.gaps=movedGaps.concat(B.gaps); B.wl=wlM.concat(B.wl);
    A.words-=k; B.words+=k; return true; };
  newLine();
  p.words.forEach((w,wi)=>{
    const fs=R*sizeOf(w);
    const momStart = w.momento && !calm && !(p.words[wi-1]||{}).momento, momEnd = w.momento && !calm && !(p.words[wi+1]||{}).momento;
    if(momStart && cur.words>0) newLine(); // o momento ganha a sua própria linha dentro do bloco
    let g=null;
    if(cur.words>0){ g=document.createElement('span'); g.className='gap'; g.style.fontSize=fs+'px'; cur.div.appendChild(g); cur.gaps.push({el:g,fs}); }
    cur.wl.push({w, gap:g?cur.gaps[cur.gaps.length-1]:null});
    const n0=cur.ls.length;
    unitsOf(w,mode).forEach((ch,li)=>{
      const s=letterStyle(p,w,li,mode);
      if(calm){ s.ax={...s.ax, wght:lerp(360,240,Ep(p)), wdth:clamp(s.ax.wdth+45*Ep(p),25,151), GRAD:0, ANGL:0, ROND:Math.max(s.ax.ROND,40*Ep(p))}; s.track=0.06*Ep(p); s.scaleY=1; }
      // Lupton: não deformar a letra. Nada de escala vertical nas falas; a altura vem dos eixos desenhados (YTUC/YTLC)
      { const st0=s.scaleY; s.scaleY=s.semAlturas?Math.min(1.2,st0):1; if(st0>1) s.ax={...s.ax, YTUC:clamp(s.ax.YTUC+(st0-1)*160,528,760), YTLC:clamp(s.ax.YTLC+(st0-1)*120,416,570)};
        else if(st0<1) s.ax={...s.ax, YTUC:clamp(s.ax.YTUC-(1-st0)*300,528,760), YTLC:clamp(s.ax.YTLC-(1-st0)*200,416,570)}; s.cap=s.semAlturas?s.cap:s.ax.YTUC/1000; }
      // Lupton: não espaçar minúsculas (desfaz a forma da palavra); só as maiúsculas podem abrir
      if(!/\p{Lu}{2,}/u.test(w.text)) s.track=Math.min(s.track,0.02);
      if(momF(w)){ s.ax={...s.ax, wght:clamp(Math.max(s.ax.wght,720)+200*Ep(p),140,1000), YTUC:760, YTLC:570}; s.cap=s.semAlturas?s.cap:0.76; } // forte: maior, black, alta (sem esticar)
      if(momC(w)){ s.ax={...s.ax, wght:lerp(330,180,Ep(p)), wdth:clamp(s.ax.wdth+70*Ep(p),25,151), GRAD:0, ANGL:0, ROND:Math.max(s.ax.ROND,40*Ep(p))}; s.track=Math.min(s.track,0.02); } // calmo: leve e larga (a largura vem do eixo, não do espaçamento)
      if(s.ligada) s.track=0;
      if(SUS>0) s.ax={...s.ax, wght:lerp(s.ax.wght,Math.min(s.ax.wght,170),SUS), GRAD:s.ax.GRAD-(s.serif?50:150)*SUS};
      s.ax=legib(s.ax, fs, U); s.fvs=fvsOf(s.ax);
      const sp=document.createElement('span'); sp.className='l'; sp.textContent=ch;
      sp.style.fontSize=fs+'px';
      const B_ = baseDaFonte(s.ax.fonte)||BASE; if(s.serif) sp.style.fontFamily=FONTES[s.ax.fonte].familia+',serif';
      sp.style.fontVariationSettings=s.fvs;
      sp.style.marginRight = s.track+'em';
      sp.style.marginBottom = -(1-B_)+'em';
      sp.style.transformOrigin = `50% ${B_*100}%`;
      sp.style.opacity=0;
      if(s.rot && !calm && !momC(w)) sp.style.rotate=s.rot.toFixed(2)+'deg'; const cp=corDe(p,w,color); if(cp!==color) sp.style.color=cp;
      cur.div.appendChild(sp);
      cur.ls.push({el:sp, li, w, start:w.start+li*stgW(w,stagger), scaleY:s.scaleY, ax:s.ax, ax0:s.ax, track:s.track, lsp:0, col:cp, fs, cap:s.cap});
    });
    // o espaço entre palavras tem de ser claramente maior do que o espaço entre letras (senão "Eusaísóum")
    if(g){ const tr=Math.max(0,...cur.ls.slice(n0).map(o=>o.track)); g.style.width=`${((cur.ls.at(-1).ax.fonte&&FONTES[cur.ls.at(-1).ax.fonte].ligada?0.3:0.22)+1.6*tr).toFixed(3)}em`; } // na manuscrita, a palavra acaba num traço que avança
    paresDe(cur.ls.slice(n0)).forEach(([o,k])=>{ o.track+=k; o.el.style.marginRight=o.track.toFixed(4)+'em'; });
    // não cabe na largura: a palavra passa para a linha seguinte
    cur.words++;
    if(cur.words>1 && cur.div.getBoundingClientRect().width > Wmax){
      // não cabe: a palavra passa para a linha seguinte, e leva com ela as palavras funcionais que a antecedem ("of my | way")
      const A=cur; let k=1; while(k<A.wl.length-1 && isFuncW(A.wl[A.wl.length-1-k].w) && !A.wl[A.wl.length-1-k].w.momento) k++;
      const B=newLine(); moveTail(A,B,k);
    }
    if((w.brk || momEnd) && wi<p.words.length-1){
      // quebras pelo sentido: nunca depois de uma palavra funcional; não deixar uma linha com uma palavra curta sozinha
      const nchars=cur.ls.length, rest=p.words.slice(wi+1), restLen=rest.reduce((a,x)=>a+[...x.text].length,0);
      const nextMom = (p.words[wi+1]||{}).momento && !calm;
      if(momEnd || nextMom || !(mode.id==='cartaz' && (nchars<5 || restLen<4 || isFuncW(w)))) newLine();
    }
  });
  // viúva: a última linha não fica com uma palavra curta sozinha (a não ser que seja o momento)
  if(lines.length>1){ const Z=lines[lines.length-1], Y=lines[lines.length-2];
    if(Z.wl.length===1 && !Z.wl[0].w.momento && [...Z.wl[0].w.text].length<=5 && Y.wl.length>=2 && !Y.wl[Y.wl.length-1].w.momento) moveTail(Y,Z,1); }
  // nenhuma linha (menos a última) acaba numa palavra funcional
  for(let i=0;i<lines.length-1;i++){ const A=lines[i], B=lines[i+1]; let k=0;
    while(k<A.wl.length-1 && isFuncW(A.wl[A.wl.length-1-k].w) && !A.wl[A.wl.length-1-k].w.momento) k++;
    if(k) moveTail(A,B,k); }
  for(let i=lines.length-1;i>=0;i--) if(!lines[i].wl.length){ lines[i].div.remove(); lines.splice(i,1); }
  // medir e, se não couber, encolher tudo por igual
  const poster = mode.id==='cartaz';
  const gapK = (poster ? 0.05 : 0.18) + 0.42*SUS, descK = poster ? 0.35 : 1;
  const measure=()=>{ let tw=0, th=0; lines.forEach((L,i)=>{
      L.w=L.div.getBoundingClientRect().width;
      L.h=Math.max(...L.ls.map(o=>o.fs*o.cap*o.scaleY));
      L.desc=descK*Math.max(0,...L.ls.filter(o=>/[gjpqyç,;]/.test(o.el.textContent)).map(o=>o.fs*0.22));
      tw=Math.max(tw,L.w); th+=L.h+(i<lines.length-1?L.desc+R*gapK:L.desc*0.6); });
    return [tw,th]; };
  let [tw,th]=measure();
  // uma palavra sozinha mais larga do que a caixa encolhe só a sua linha (não arrasta a frase toda para um tamanho ilegível)
  // a linha da palavra mais forte pode usar a largura toda da caixa
  const topo=Math.max(...p.words.map(w=>w.int));
  lines.forEach(L=>{ L.lim=L.wl.some(x=>x.w.int===topo) ? Math.min(W,H*1.25) : Wmax; if(L.w>L.lim) condensar(p, L, L.lim); });
  lines.forEach(L=>{ if(L.w>L.lim){ const f=L.lim/L.w; L.ls.forEach(o=>{ o.fs*=f; o.el.style.fontSize=o.fs+'px'; }); L.gaps.forEach(G=>{ G.fs*=f; G.el.style.fontSize=G.fs+'px'; }); } });
  [tw,th]=measure();
  if(SUS<=0.5){ hierarquia(p, lines); [tw,th]=measure(); }
  const k=Math.min(1, ...lines.map(L=>L.lim/L.w), Hmax/th);
  // a frase não cabe na altura e o bloco ficou uma coluna estreita (uma palavra por linha): voltar a partir as linhas com letra mais pequena
  if(k<0.85 && tw*k < Wmax*0.75 && rs>0.35) return layoutSpeech(st, p, rs*Math.max(0.6, Math.sqrt(k)));
  if(k<1){
    lines.forEach(L=>{ L.ls.forEach(o=>{ o.fs*=k; o.el.style.fontSize=o.fs+'px'; }); L.gaps.forEach(G=>{ G.el.style.fontSize=(G.fs*k)+'px'; }); });
    [tw,th]=measure();
  }
  // tamanho mínimo de leitura (5% da largura do palco) e tamanho ótico/peso de acordo com o tamanho final
  const minF=U*0.05;
  lines.forEach(L=>L.ls.forEach(o=>{ if(o.fs<minF){ o.fs=minF; o.el.style.fontSize=o.fs+'px'; } o.ax=o.ax0=legib(o.ax0,o.fs,U); o.el.style.fontVariationSettings=fvsOf(o.ax); }));
  [tw,th]=measure();
  // cartaz: todas as linhas ficam com a largura da mais larga (bloco justificado).
  // A hierarquia de tamanhos continua a vir da voz: primeiro alarga-se a letra (wdth), depois um pouco o corpo, e só no fim o espaço entre letras.
  if(false && poster && lines.length>1){ // v31: deixa de justificar; cada linha alinha pela posição da voz (esq./centro/dir.)
    const T=Math.max(...lines.map(L=>L.w));
    const setAx=(L,d)=>{ L.ls.forEach(o=>{ o.ax={...o.ax0, wdth:clamp(o.ax0.wdth+d,25,151)}; o.el.style.fontVariationSettings=fvsOf(o.ax); }); return L.div.getBoundingClientRect().width; };
    const setFs=(L,f)=>{ L.ls.forEach(o=>{ o.fs*=f; o.el.style.fontSize=o.fs+'px'; }); L.gaps.forEach(G=>{ G.fs*=f; G.el.style.fontSize=(G.fs*k)+'px'; }); };
    lines.forEach(L=>{
      let w=L.w; if(w>=T*0.995) return;
      // 1) alargar as letras
      if(setAx(L,125)<=T) w=setAx(L,125); else { let lo=0, hi=125; for(let it=0;it<8;it++){ const mid=(lo+hi)/2; if(setAx(L,mid)<=T) lo=mid; else hi=mid; } w=setAx(L,lo); }
      // 2) corpo até +25%
      if(w<T*0.995){ setFs(L, Math.min(1.25, T/w)); w=L.div.getBoundingClientRect().width; }
      // 3) o resto em espaço entre letras
      // se ainda falta muito (palavra curta de ligação, ex.: "da"), fica pequena e alinhada, em vez de espaçada
      if(w<T*0.995 && w>=T*0.8 && L.ls.length>1 && !L.ls.some(o=>FONTES[o.ax.fonte].ligada)){ const x=Math.min((T-w)/(L.ls.length-1), 0.06*Math.max(...L.ls.map(o=>o.fs))); L.ls.slice(0,-1).forEach(o=>{ o.lsp=x; o.el.style.marginRight=`calc(${o.track}em + ${x}px)`; }); }
    });
    [tw,th]=measure();
    const k3=Math.min(1,Hmax/th);
    if(k3<1){ lines.forEach(L=>{ L.ls.forEach(o=>{ o.fs*=k3; o.el.style.fontSize=o.fs+'px'; if(o.lsp){ o.lsp*=k3; o.el.style.marginRight=`calc(${o.track}em + ${o.lsp}px)`; } }); L.gaps.forEach(G=>{ G.fs*=k3; G.el.style.fontSize=(G.fs*k)+'px'; }); }); [tw,th]=measure(); }
  }
  const gap=R*gapK*Math.min(1,k);
  th = lines.reduce((a,L,i)=>a+L.h+(i<lines.length-1?L.desc+gap:L.desc*0.6),0);
  const anchor = !mode.pos ? 'mc' : posDe(p.v); // o momento calmo fica na posição de quem fala
  const blockW = Math.max(...lines.map(L=>L.div.getBoundingClientRect().width));
  let y = anchor[0]==='m' ? (SH-th)/2 : anchor[0]==='t' ? pad*1.6 : SH-pad-th;
  lines.forEach(L=>{
    Object.assign(L.div.style,{top:y+'px',height:L.h+'px'});
    alinhar(L.div, anchor, SW, pad);
    y+=L.h+L.desc+gap;
    const li2=lines.indexOf(L);
    L.ls.forEach(o=>{ o.i=st.letters.length; o.line=li2; st.letters.push(o); });
  });
  settleLines(st, lines, anchor, SW, SH, p);
  const sr=st.el.getBoundingClientRect();
  st.minFs = Math.min(...st.letters.map(o=>o.fs));
  st.letters.forEach((o,k2)=>{ const r=o.el.getBoundingClientRect(); o.cx=r.left+r.width/2-sr.left; o.cy=r.top+r.height/2-sr.top; o.prev=k2?st.letters[k2-1]:null; });
}

// Momentos: a palavra toma conta do ecrã (encaixe na caixa, como nas referências)
function layoutFill(st, p){
  const mode=st.mode, block=st.block;
  block.innerHTML=''; st.letters=[]; block.style.transform='';
  const SW=st.el.clientWidth, SH=st.el.clientHeight; if(!SW) return;
  const U=stU(SW,SH), pad=U*0.07, W=SW-2*pad, H=SH-2*pad;
  const color = mode.color ? corFrase(p) : COL.cream;
  const lines = breakLines(p.words).map(line=>{
    const BASE = BASES[mode.font]||0.8;
    const div=document.createElement('div'); div.className='line'; div.style.fontSize='100px'; div.style.color=color; div.style.fontFamily=`"${mode.font}"`;
    let maxS=0, maxCap=0, lineInt=0; const ls=[];
    line.words.forEach((w,wi)=>{
      if(wi>0){ const g=document.createElement('span'); g.className='gap'; g.style.width=`${(0.22+1.6*Math.max(0,letterStyle(p,w,0,mode).track)).toFixed(3)}em`; div.appendChild(g); }
      lineInt=Math.max(lineInt,w.int);
      const chars=unitsOf(w,mode);
      const stagger = lerp(0.06,0.012,p.rate);
      chars.forEach((ch,li)=>{
        const s=letterStyle(p,w,li,mode);
        const sp=document.createElement('span'); sp.className='l'; sp.textContent=ch;
        const B_ = baseDaFonte(s.ax.fonte)||BASE; if(s.serif) sp.style.fontFamily=FONTES[s.ax.fonte].familia+',serif';
        sp.style.fontVariationSettings=s.fvs;
        sp.style.marginRight = (s.ligada?0:Math.max(0.005,s.track))+'em'; // esticada na vertical, letra encostada colava à vizinha
        sp.style.marginBottom = -(1-B_)+'em';
        sp.style.transformOrigin = `50% ${B_*100}%`;
        sp.style.opacity=0;
        const cp=corDe(p,w,color); if(cp!==color) sp.style.color=cp;
        div.appendChild(sp);
        maxS=Math.max(maxS,s.scaleY); maxCap=Math.max(maxCap,s.cap);
        ls.push({el:sp, i:st.letters.length+ls.length, li, w, start:w.start+li*stgW(w,stagger), scaleY:s.scaleY, ax:s.ax, col:cp, track:s.ligada?0:Math.max(0.005,s.track)});
      });
      paresDe(ls.slice(-chars.length)).forEach(([o,k])=>{ o.el.style.marginRight=(o.track+k).toFixed(4)+'em'; });
    });
    block.appendChild(div);
    const nat=div.getBoundingClientRect().width;
    const r = p.momento ? lerp(1,1.5,Ep(p)) : lerp(1, 0.6+0.8*lineInt, Ep(p)); // tamanho relativo vem da intensidade, não da largura da linha
    const desc = /[gjpqyç,;]/.test(line.words.map(w=>w.text).join('')) ? 0.22 : 0;
    return {div, ls, nat, r, maxS, maxCap, int:lineInt, desc};
  });
  // um só tamanho base para a frase: a linha mais larga (já com o seu fator) enche a caixa
  const Wmax = W*(mode.pos ? (p.momento ? 0.8 : 0.86) : 1); // o momento forte também deixa ver de que lado está quem fala
  let base = 0.92*Math.min(...lines.map(L=>100*Wmax/(L.nat*L.r))); // folga para as letras incharem
  lines.forEach(L=>{ L.fs = Math.min(base*L.r, H*0.5/(L.maxCap*L.maxS)); });
  const gapK = mode.id==='cartaz' ? 0.06 : 0.2;
  let total=0; lines.forEach((L,i)=>{ L.h=L.fs*L.maxCap*L.maxS; total+=L.h+(i?L.fs*gapK*L.maxCap:0)+(i<lines.length-1?L.fs*L.desc:L.fs*L.desc*0.6); });
  if(total>H){ const k=H/total; lines.forEach(L=>{L.fs*=k;L.h*=k;}); total=H; }
  // encaixar na caixa: esticar as linhas na vertical, mais as mais intensas (como em TOO MUCH / REST!)
  const targetH = p.momento ? H*(mode.pos?0.8:0.94) : H*(mode.pos?0.6:0.94)*(0.45+0.55*Ep(p)); // momento: a palavra toma conta do ecrã
  lines.forEach(L=>L.vs=1);
  if(total<targetH && Ep(p)>0){
    const extra=targetH-total;
    const wsum=lines.reduce((a,L)=>a+(0.25+L.int)*L.h,0);
    // esticar no máximo 3× (2,4× se a linha tiver acentos em maiúsculas, para o acento não se separar da letra)
    lines.forEach(L=>{ const cap=p.momento ? (/[ÀÁÂÃÄÈÉÊÌÍÎÒÓÔÕÚÙÛ]/.test(L.div.textContent)?2.4:3) : 1.8;
      L.vs=Math.min(cap, 1+extra*(0.25+L.int)/wsum); total+=L.h*(L.vs-1); L.h*=L.vs; });
  }
  let y;
  const anchor = !mode.pos ? 'mc' : posDe(p.v);
  if(anchor[0]==='m') y=(SH-total)/2; else if(anchor[0]==='t') y=pad*1.6; else y=SH-pad-total;
  lines.forEach((L,i)=>{
    if(i) y+=L.fs*gapK*L.maxCap;
    Object.assign(L.div.style,{fontSize:L.fs+'px',top:y+'px',height:L.h+'px'});
    alinhar(L.div, anchor, SW, pad);
    y+=L.h+L.fs*L.desc;
    L.ls.forEach(o=>{o.fs=L.fs; o.scaleY*=L.vs; o.line=i; o.ax=legib(o.ax,o.fs,U); o.el.style.fontVariationSettings=fvsOf(o.ax); st.letters.push(o);});
  });
  settleLines(st, lines, anchor, SW, SH, p);
  // centro de cada letra no palco e a letra de onde nasce (a anterior)
  const sr=st.el.getBoundingClientRect();
  st.minFs = Math.min(...st.letters.map(o=>o.fs));
  st.letters.forEach((o,k)=>{ const r=o.el.getBoundingClientRect(); o.cx=r.left+r.width/2-sr.left; o.cy=r.top+r.height/2-sr.top; o.prev=k?st.letters[k-1]:null; });
}

// ---------- Animação ----------
const easeOut=x=>1-Math.pow(1-x,3);
const easeInOut=x=>{x=clamp(x,0,1);return x<.5?4*x*x*x:1-Math.pow(-2*x+2,3)/2;};
const MT=0.6; // duração da metamorfose entre frases (s)
function hexRgb(h){h=h.replace('#','');return [0,2,4].map(i=>parseInt(h.slice(i,i+2),16));}
function mixColor(a,b,k){ if(a===b) return a; const A=hexRgb(a),B=hexRgb(b); return `rgb(${A.map((v,i)=>Math.round(v+(B[i]-v)*k)).join(',')})`; }
const easeBack=x=>{const c=1.9;return 1+(c+1)*Math.pow(x-1,3)+c*Math.pow(x-1,2);};
const easePop=x=>{const c=3.2;return 1+(c+1)*Math.pow(x-1,3)+c*Math.pow(x-1,2);}; // surpresa: ressalto maior e mais curto
let reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
const rnd = n=>{ const x=Math.sin(n*127.1+311.7)*43758.5453; return x-Math.floor(x); };

function phraseAt(tt){
  for(let i=phrases.length-1;i>=0;i--){ if(tt>=phrases[i].show-0.001) return tt<phrases[i].until? i : -1; }
  return -1;
}

function render(tt){
  const pi=phraseAt(tt);
  stages.forEach(st=>{
    const poster = st.mode.id==='cartaz';
    if(pi!==st.cur){
      // a frase anterior não desaparece de repente: sai enquanto a nova entra
      if(st.out) st.out.block.remove();
      st.out = st.letters.length ? {block:st.block, letters:st.letters, t:tt, op:parseFloat(st.block.style.opacity||1), pi:st.cur} : null;
      if(!st.out) st.block.remove();
      const nb=document.createElement('div'); nb.className='block'; st.wrap.appendChild(nb); st.block=nb; st.letters=[];
      const prevPi=st.cur; st._wc=null; if(st.ghost){ st.ghost.remove(); st.ghost=null; }
      st.cur=pi; st.mt=null; st.md=pi>=0?phrases[pi].md:MT; if(pi>=0) layout(st,phrases[pi]);
      st.fxSkip=false;
      if(poster && pi>=0 && prevPi>=0 && st.out && !reduce){
        const np=phrases[pi], op_=phrases[prevPi];
        if(FXk(np,'atropelo')>0 && np.v!==op_.v && np.start-op_.end<0.25 && !np.momento){
          const sr=st.el.getBoundingClientRect(), rb=st.out.block.getBoundingClientRect();
          const nl=st.letters.length?st.letters:null; let nx=sr.width/2, ny=sr.height/2;
          if(nl){ nx=nl.reduce((a,o)=>a+o.cx,0)/nl.length; ny=nl.reduce((a,o)=>a+o.cy,0)/nl.length; }
          const ox=rb.left+rb.width/2-sr.left, oy=rb.top+rb.height/2-sr.top; let vx=ox-nx, vy=oy-ny; const n=Math.hypot(vx,vy)||1;
          const k=0.6+0.4*clamp((0.25-(np.start-op_.end))/0.25,0,1);
          st.out.atr={t:tt, k, vx:vx/n, vy:vy/n, org:(ox<nx?'left ':'right ')+(oy<ny?'top':'bottom'), last:st.out.letters.filter(o=>o.w===op_.words[op_.words.length-1])};
          st.fxSkip=true;
        } else if(FXk(np,'anafora')>0 && fxPrefix(op_,np) && !np.momento && !op_.momento){
          // anáfora (v40b): o início repetido fica no sítio ; só o resto muda
          const pre=fxPrefix(op_,np), n=(op_._anaN||1)+1; np._anaN=n; st.anaT=tt;
          const sr=st.el.getBoundingClientRect();
          const oldPre=st.out.letters.filter(o=>op_.words.indexOf(o.w)>-1 && op_.words.indexOf(o.w)<pre);
          const newPre=st.letters.filter(o=>np.words.indexOf(o.w)>-1 && np.words.indexOf(o.w)<pre);
          newPre.forEach((o,k2)=>{ const q=oldPre[Math.min(k2,oldPre.length-1)]; let dx=0,dy=0,ks=1;
            if(q){ const r=q.el.getBoundingClientRect(), rn=o.el.getBoundingClientRect(); dx=(r.left+r.width/2)-(rn.left+rn.width/2); dy=(r.top+r.height/2)-(rn.top+rn.height/2); ks=r.width/Math.max(1,o.el.offsetWidth); }
            o.ana={dx,dy,n,ks:clamp(ks,0.3,3)}; });
          // v40c: o bloco antigo sai logo (sem dobrar), para não se sobrepor ao início que fica
          st.out.block.remove(); st.out=null;
          st.fxSkip=true;
        }
      }
      // líquido: cada letra nova nasce de uma letra antiga e escorre do sítio dela (também de canto para canto)
      if(poster && pi>=0 && st.out && !st.fxSkip && st.out.op>0.3 && !reduce && !isCalm(phrases[pi]) && !isCalm(phrases[st.out.pi])){
        // CARTAZ (como em TOO INTENSE → TOO DIFFICULT): passagem muito rápida em que a forma da frase antiga
        // se transforma na nova. Cada letra nova nasce da parte da frase antiga que ocupa o mesmo sítio
        // relativo do bloco (o "envelope" mantém-se), esticando-se de um tamanho para o outro.
        const sr=st.el.getBoundingClientRect();
        const box=el=>{const r=el.getBoundingClientRect(); return {x:r.left-sr.left, y:r.top-sr.top, w:Math.max(1,r.width), h:Math.max(1,r.height)};};
        const O=st.out.letters, I=st.letters.filter(o=>o.w===phrases[pi].words[0]);
        if(O.length && I.length){
          const ob=O.map(o=>box(o.el)), ib=I.map(o=>box(o.el));
          const env=bs=>{ const x0=Math.min(...bs.map(b=>b.x)), y0=Math.min(...bs.map(b=>b.y)), x1=Math.max(...bs.map(b=>b.x+b.w)), y1=Math.max(...bs.map(b=>b.y+b.h)); return {x:x0,y:y0,w:Math.max(1,x1-x0),h:Math.max(1,y1-y0)}; };
          const eo=env(ob), ei=env(ib);
          const nrm=(b,e)=>[(b.x+b.w/2-e.x)/e.w, (b.y+b.h/2-e.y)/e.h];
          const no=ob.map(b=>nrm(b,eo)), ni=ib.map(b=>nrm(b,ei));
          const near=(p,list)=>{ let best=0,bd=1e9; list.forEach((q,k)=>{ const d=(p[0]-q[0])**2+2*(p[1]-q[1])**2; if(d<bd){bd=d;best=k;} }); return best; };
          I.forEach((o,j)=>{ const k=near(ni[j],no), a=ob[k], b=ib[j];
            o.morph={dx:(a.x+a.w/2)-(b.x+b.w/2), dy:(a.y+a.h/2)-(b.y+b.h/2), sx:clamp(a.w/b.w,0.2,5), sy:clamp(a.h/(b.h*o.scaleY),0.2,5), ax:O[k].ax, col:O[k].col, fit:true}; });
          O.forEach((o,k)=>{ const j=near(no[k],ni), a=ob[k], b=ib[j];
            o.to=[(b.x+b.w/2)-(a.x+a.w/2), (b.y+b.h/2)-(a.y+a.h/2)]; o.ts=[clamp(b.w/a.w,0.2,5), clamp(b.h/a.h,0.2,5)]; });
          st.mt=tt; st.md=clamp(phrases[pi].md*0.35, 0.12, 0.2);
        }
      }
    }
    // ----- saída da frase anterior -----
    if(st.out && st.out.atr){
      const O=st.out, A=O.atr, dt=tt-O.t;
      if(dt<0 || dt>1.4){ O.block.remove(); st.out=null; if(st.block) st.block.style.transform=''; }
      else { const SW=stU(st.el.clientWidth,st.el.clientHeight), g=1-Math.exp(-dt*12), sp=Math.exp(-dt*6)*Math.sin(dt*14), m_=A.k*SW*(0.035*g+0.07*sp);
        O.block.style.transformOrigin=A.org;
        O.block.style.transform=`translate(${(A.vx*m_).toFixed(1)}px,${(A.vy*m_).toFixed(1)}px) scale(${(1-0.48*A.k*g+0.12*A.k*sp).toFixed(3)})`;
        O.block.style.opacity=Math.max(0,1-Math.pow(dt/1.3,0.8)).toFixed(3);
        A.last.forEach(o=>{ o.el.style.fontVariationSettings=fvsOf({...o.ax, wght:Math.max(140,o.ax.wght-300*A.k*g), wdth:Math.max(25,o.ax.wdth-60*A.k*g)}); });
        const lo=A.k*SW*0.15*Math.exp(-dt*9); if(st.block) st.block.style.transform=`translate(${(-A.vx*lo).toFixed(1)}px,${(-A.vy*lo).toFixed(1)}px)`; }
    } else if(st.out){
      const O=st.out, OUT=st.mt!=null?st.md:(poster?0.24:0.3);
      if(tt<O.t || tt-O.t>OUT+0.4){ O.block.remove(); st.out=null; }
      else for(const o of O.letters){
        if(o.to && o.ts && st.mt!=null){
          const q=clamp((tt-O.t)/OUT,0,1), e=easeInOut(q), smear=1+0.35*Math.sin(Math.PI*q);
          o.el.style.opacity = q<0.5 ? 1 : 0; // sem transparências: troca seca a meio, como no GIF
          o.el.style.transform = `translate(${(o.to[0]*e).toFixed(2)}px,${(o.to[1]*e).toFixed(2)}px) scale(${(lerp(1,o.ts[0],e)*smear).toFixed(3)},${(o.scaleY*lerp(1,o.ts[1],e)).toFixed(3)})`;
          continue;
        }
        if(o.to && st.mt!=null){
          const e=easeInOut((tt-O.t)/OUT);
          o.el.style.opacity = 1-e;
          o.el.style.transform = `translate(${(o.to[0]*e).toFixed(2)}px,${(o.to[1]*e).toFixed(2)}px) scale(1,${o.scaleY.toFixed(3)})`;
          continue;
        }
        if(poster){
          // cartaz: as letras dobram-se para dentro (estreitam e baixam até à linha de base), em vaga
          const q = reduce?1:clamp((tt-O.t-(o.i%14)*0.012)/OUT,0,1), e=q*q;
          o.el.style.fontVariationSettings = fvsOf({...o.ax, wdth:lerp(o.ax.wdth,25,e)});
          o.el.style.opacity = e>0.85 ? (1-e)/0.15 : 1;
          o.el.style.transform = `scale(1,${(o.scaleY*(1-e)).toFixed(3)})`;
          continue;
        }
        const q = reduce?1:clamp((tt-O.t-(o.i%12)*0.018)/OUT,0,1), e=easeOut(q);
        o.el.style.fontVariationSettings = fvsOf(mixAx(o.ax,SEED,e));
        o.el.style.opacity = 1-e;
        o.el.style.transform = `translate(0px,${(e*0.18*o.fs).toFixed(2)}px) scale(1,${(o.scaleY*(1+0.25*e)).toFixed(3)})`;
      }
    }
    st.birth=false;
    if(pi<0) return;
    const p=phrases[pi];
    const fade = tt>p.fadeAt ? clamp(1-(tt-p.fadeAt)/0.4,0,1) : 1;
    st.block.style.opacity=fade;
    const m = reduce?0:Ep(p);
    for(const o of st.letters){
      let s=tt-o.start; const el=o.el, fs=o.fs, i=o.i; if(o.ana && FXk(p,'anafora')>0) s=Math.max(s,5);
      if(o.morph && st.mt!=null && tt>=st.mt){
        if(tt<st.mt+st.md && o.morph.fit){
          const q=(tt-st.mt)/st.md, g2=easeInOut(q), smear=1+0.35*Math.sin(Math.PI*q);
          el.style.fontVariationSettings=fvsOf(o.ax);
          el.style.opacity=q<0.5?0:1;
          el.style.color=q<0.5?o.morph.col:o.col; // a cor muda de golpe, a meio
          el.style.transform=`translate(${(o.morph.dx*(1-g2)).toFixed(2)}px,${(o.morph.dy*(1-g2)).toFixed(2)}px) scale(${(lerp(o.morph.sx,1,g2)*smear).toFixed(3)},${(o.scaleY*lerp(o.morph.sy,1,g2)).toFixed(3)})`;
          continue;
        }
        if(tt<st.mt+st.md){
          const g2=easeInOut((tt-st.mt)/st.md);
          const ma=mixAx(o.morph.ax,o.ax,g2); ma.wdth=Math.min(ma.wdth,o.ax.wdth); ma.wght=Math.min(ma.wght,Math.max(o.ax.wght,600)); el.style.fontVariationSettings=fvsOf(ma);
          el.style.opacity=g2;
          el.style.color=mixColor(o.morph.col,o.col,g2);
          el.style.transform=`translate(${(o.morph.dx*(1-g2)).toFixed(2)}px,${(o.morph.dy*(1-g2)).toFixed(2)}px) scale(1,${o.scaleY.toFixed(3)})`;
          continue;
        }
        s=Math.max(s,3); el.style.color=o.col;
      }
      if(s<0){ el.style.opacity=0; continue; }
      const pv = o.prev;
      let a=o.ax, tx=0, ty=0, sk=0, sc=1, op=1, sy=o.scaleY;

      if(poster){
        // CARTAZ: a letra desdobra-se a partir da anterior (estreita → largura certa) e assenta com um ressalto curto.
        const calmP = isCalm(p);
        const MX = mixForma(p,o.w), W = k=>(MX[k]||0), fillP = p.momento && !calmP;
        const dom = Object.keys(MX).reduce((a,k)=>MX[k]>(MX[a]||0)?k:a, o.w.emo||p.emo);
        let BD = calmP ? 0.35 : lerp(0.3,0.13,p.rate)*(1 + 0.6*W('tristeza') + 0.4*W('medo'));
        if(!calmP){ BD = lerp(BD, 0.07, W('raiva')); BD = lerp(BD, 0.1, W('surpresa')); }
        const wC = o.w.momento && o.w.mtipo==='calmo' && !fillP, wF = o.w.momento && o.w.mtipo!=='calmo' && !fillP;
        if(wC) BD = 0.5; // momento calmo: entra devagar, sem ressalto
        if(wF) BD = Math.min(BD, 0.1); // momento forte: entra seco
        const q = reduce?1:clamp(s/BD,0,1);
        const g = (calmP||wC) ? easeInOut(q) : dom==='raiva' ? easeOut(q) : dom==='surpresa' ? easePop(q) : easeBack(q);
        const gc = clamp(g,0,1);
        if(q<1){
          a = {...o.ax, wdth:lerp(25,o.ax.wdth,gc), wght:lerp(Math.max(140,o.ax.wght*0.5),o.ax.wght,gc)};
          if(pv && pv.line===o.line) tx = (pv.cx-o.cx)*(1-gc)*0.6;
          op = Math.min(1,q*5);
          // medo: hesita (cresce, recua, volta)
          const hz = W('medo')*m*Math.max(0,Math.sin(q*Math.PI*2.2))*(q<0.55?1:0);
          op *= 1-0.6*hz; a = {...a, wght:lerp(a.wght, Math.max(140,a.wght*0.6), hz)}; // hesita sem esticar a letra
          // surpresa: estala a partir de pequena; nojo: entra maior e contrai-se
          sc *= lerp(1, lerp(0.55,1,gc), W('surpresa')*m) * lerp(1, lerp(1.12,1,gc), W('nojo')*m);
        }
        const ws = tt-o.w.start;  // tempo desde que a palavra começou a ser dita
        // palavra forte: um único "soco" quando é dita
        if(!calmP && !wC && (o.w.int>0.7 || wF) && ws>=0 && ws<0.35){ a = {...a, GRAD: a.GRAD + (1-ws/0.35)*(wF?150:100)*m*Math.max(0.5,(o.w.int-0.5)*2)}; } // v38: soco pelo GRAD (engrossa sem mudar a largura nem tapar as vizinhas)
        const idle = s-BD;
        if(idle>0){
          if(o.wi==null) o.wi=p.words.indexOf(o.w);
          if(W('alegria')){ const h=clamp(idle/0.32,0,1), a=fs*m*W('alegria'); ty -= Math.sin(h*Math.PI)*0.14*a; // um salto, não um saltitar sem fim
            ty += (rnd(i*3.1)-.5)*0.07*a - Math.min(o.wi*0.02,0.08)*a; } // linha de base brincalhona que sobe palavra a palavra
          if(W('tristeza')){ ty += (Math.min(idle*0.03,0.06) + (fillP?0:Math.min(o.wi*0.035,0.14)) + (fillP?0:descai(o)*Math.min(1,idle/0.4)))*fs*m*W('tristeza'); } // afunda e a linha de base desce palavra a palavra
          if(W('raiva') && o.w.int>0.6){ const k=0.035*fs*m*W('raiva')*Math.max(0,1-idle/0.22); tx+=Math.sin(tt*90+i*7)*k; } // tremor só nas palavras fortes
          if(W('medo')){ a = {...a, slnt: a.slnt - (0.5+0.5*Math.sin(tt*2.2+o.wi*1.3))*8*m*W('medo')}; /* inclinação desenhada (slnt), igual em toda a palavra */ ty += (rnd(i*5.7)-.5)*0.05*fs*m*W('medo'); } // inclinação instável e letras desalinhadas
          if(W('surpresa')){ if(p._pk==null) p._pk=picoSurpresa(p);
            const r=Math.min(1,idle/0.25)*m*W('surpresa'); ty -= 0.05*fs*r; if(o.wi===p._pk && !fillP){ ty -= 0.08*fs*r; sc *= 1+0.06*r; } } // a frase sobe; a palavra mais forte salta e fica suspensa
          if(W('nojo')){ // recua: inclina para trás e as letras afastam-se do centro da palavra
            if(o.wcx==null){ const ws2=st.letters.filter(x=>x.w===o.w); const x0=Math.min(...ws2.map(x=>x.cx)), x1=Math.max(...ws2.map(x=>x.cx)); o.wcx=(x0+x1)/2; o.whw=Math.max(1,(x1-x0)/2); }
            const r=Math.min(1,idle/0.4)*m*W('nojo'); tx += clamp((o.cx-o.wcx)/o.whw,-1,1)*0.05*fs*r; }
        }
        if(o.mel==null) o.mel=melDe(p,o);
        ty -= o.mel*(o.mel>0?0.1:0.04)*fs*m*Math.min(1,Math.max(0,ws+0.05)/0.25); // v38: melodia = linha de base: agudo sobe até 10% do corpo, grave desce só até 4% (mais do que isso, a descendente tocava na linha de baixo)
        if(wC && !reduce){ ty -= 0.03*fs*m*Math.sin(Math.min(1,idle/1.2)*Math.PI/2); } // calmo: fica suspenso, sobe um pouco
        if(st.mode.wave && !reduce && !calmP && !wC){
          // onda lenta que percorre a linha: sobe/desce, inclina-se com a onda e a largura respira
          const ph = tt*0.8 - o.cx/fs*0.6 + o.line*0.9;
          const amp = (1 + 0.5*W('alegria') - 0.3*W('tristeza') - 0.3*W('nojo')) * m * (0.6 + 2*fluOf(p)); // a fluidez da fala também faz ondular mais
          ty += Math.sin(ph)*0.018*fs*amp;
          // v38 (Lupton): a inclinação e a respiração da largura são por PALAVRA e pelos eixos desenhados (slnt, wdth),
          // para todas as letras da palavra terem os mesmos eixos e o kerning da fonte se manter
          if(o.wi==null) o.wi=p.words.indexOf(o.w);
          const pw = tt*0.8 - o.wi*0.9 + o.line*0.9;
          a = {...a, slnt: a.slnt - (1+Math.cos(pw))*1.2*amp, wdth:clamp(a.wdth + (Math.sin(pw*0.7)-1)*1.75*amp,25,151)};
        }
      }
      if(poster && FXk(p,'letra')>0 && o.li===o.w.hold && !reduce){ const pr=clamp((tt-o.w.start)/Math.max(0.12,o.w.end-o.w.start),0,1), e2=(1-(1-pr)*(1-pr))*FXk(p,'letra');
        const base=o.prev&&o.prev.w===o.w?o.prev.ax.wdth:Math.max(25,o.ax.wdth-40); a={...a, wdth:lerp(base,a.wdth,e2), wght:clamp(a.wght+130*e2,100,1000)}; }
      if(o.ana && FXk(p,'anafora')>0){ const e3=easeInOut(clamp((tt-(st.anaT||0))/0.3,0,1)); tx+=o.ana.dx*(1-e3); ty+=o.ana.dy*(1-e3); sc*=lerp(o.ana.ks,1,e3);
        }
      if(poster && !reduce){ const [mx,my]=fxMassa(st,p,o,tt,stU(st.el.clientWidth,st.el.clientHeight)); tx+=mx; ty+=my;
        if(FXk(p,'massa')>0 && o.w.int>=Math.max(0.6,fxMu(p.v)+0.18)){ const ws2=tt-o.w.start; if(ws2>=0&&ws2<0.5) a={...a, wght:clamp(a.wght+140*FXk(p,'massa')*Math.exp(-ws2*9),100,1000)}; } }
      el.style.fontVariationSettings = fvsOf(a);
      el.style.opacity=op;
      el.style.transform=`translate(${tx.toFixed(2)}px,${ty.toFixed(2)}px) scale(${sc.toFixed(3)},${(sc*sy).toFixed(3)})`;
    }
  });
  // transcrição
  if(opcoes.aoRender) opcoes.aoRender(tt, pi);
}


function reiniciar(){
  phrases.forEach(p=>{ p._aj=null; });
  stages.forEach(st=>{ st.cur=-1; st.block.innerHTML=''; st.letters=[]; if(st.out){st.out.block.remove(); st.out=null;} st.mt=null; if(st.ghost){st.ghost.remove(); st.ghost=null;} st.block.style.transform=''; });
}
// ---------- Leitura: porque é que esta palavra tem esta forma ----------
// Compõe-se a frase inteira outra vez, num palco escondido, tirando uma causa de cada vez (a força desta palavra, o ritmo, a emoção).
// Compara-se a letra já no sítio, depois de as linhas terem sido apertadas para caber: o que se diz é o que se vê.
let sombra=null, lida=null;
function comporSem(p, troca){
  const o=stages[0]; if(!sombra){ const el=o.el.cloneNode(false); el.removeAttribute('id'); el.setAttribute('aria-hidden','true'); el.innerHTML='<div class="goo"><div class="block"></div></div>'; sombra={mode:o.mode, el, wrap:el.firstChild, block:el.querySelector('.block'), cur:-1, letters:[], out:null, mt:null}; }
  sombra.el.style.cssText=`visibility:hidden;pointer-events:none;inset:0 auto auto 0;width:${o.el.clientWidth}px;height:${o.el.clientHeight}px`; if(!sombra.el.isConnected) o.el.after(sombra.el);
  const q=troca(p); if(q.momento && !isCalm(q)) layoutFill(sombra,q); else layoutSpeech(sombra,q);
  return q.words.map(w=>sombra.letters.filter(x=>x.w===w).map(x=>({ax:x.ax0||x.ax, fs:x.fs})));
}
function leitura(tt){
  const pi=phraseAt(tt), p=phrases[pi], st=stages[0]; if(!p) return null;
  let wi=0; p.words.forEach((x,i)=>{ if(x.start<=tt+0.001) wi=i; }); const w=p.words[wi], ls=st.letters.filter(o=>o.w===w); if(!ls.length) return null;
  const li=Math.min(ls.length-1, w.hold===0 ? 1 : 0), eu=ls[li], ax=eu.ax0||eu.ax;
  // as contas só se refazem quando a palavra ou a composição mudam
  if(!lida || lida.st!==st.letters || lida.w!==w){
    if(!lida || lida.st!==st.letters) lida={ st:st.letters, ritmo:comporSem(p,q=>({...q,rate:0.5})), emocao:comporSem(p,q=>({...q,mix:null,emo:'neutro',words:q.words.map(x=>({...x,emix:null}))})) };
    lida.w=w; lida.forca=comporSem(p,q=>({...q,words:q.words.map(x=>x===w?{...x,rel:0}:{...x})})); sombra.block.innerHTML=''; sombra.letters=[];
    lida.dif={}; lida.tamanho={};
    for(const k of ['forca','ritmo','emocao']){ const s=lida[k][wi][li]; lida.dif[k]={}; for(const e of ['wght','wdth','YTLC','XOPQ','YOPQ','slnt','ANGL','ROND','WOBL']) lida.dif[k][e]=s?ax[e]-s.ax[e]:0; lida.tamanho[k]=s?eu.fs/s.fs:1; }
  }
  const md=(w.src&&w.src.medidas)||{}, pf=PROF&&PROF[p.v], hz=+md.tom_hz||0, ref=pf?pf.tomHz:null, mel=melDe(p,eu), hold=w.hold>=0&&ls[w.hold], outra=hold&&ls.find(o=>o!==hold);
  return { frase:(p.src||{}).id??null, texto:w.text, voz:p.v, forca:w.int, ritmo:p.rate, mistura:mixDe(p,w), dif:lida.dif, tamanho:lida.tamanho, serif:!!ax.serif, fonte:ax.fonte, escolhida:eFonte(AJ(p).fonte),
    tom:hz>0&&ref>0 ? 12*Math.log2(hz/ref) : null, desvio:reduce||p.momento&&!isCalm(p) ? 0 : mel*(mel>0?0.1:0.04)*Ep(p), // em corpos de letra, como no render
    segura:outra && hold.ax.wdth-outra.ax.wdth>=5 ? [...w.text][w.hold] : null,
    maiusculas:w.int>=CAPS, sussurro:fxSus(p)*FXk(p,'sussurro'), estreitada:Math.max(0,(eu.wdthQuer??ax.wdth)-ax.wdth),
    modo:pf ? { estilo:pf.estilo, inclina:7*Math.max(0,pf.r)*AJ(p).expressividade*kPerfil(p) } : null,
    letras:ls.map(o=>({ch:o.el.textContent, fvs:fvsOf(o.ax), fonte:o.ax.fonte, cor:o.col})), eixos:{...ax} };
}
// ---------- Frase parada, para o cartaz ----------
// Assenta uma frase como se mais nenhuma viesse a seguir e diz que retângulo de tinta ocupa, em px do palco.
function parada(i){
  const st=stages[0], todas=phrases, p=todas[i], u=p.until, f=p.fadeAt;
  phrases=[p]; p.until=p.fadeAt=Infinity; reiniciar(); render(p.end+3);
  phrases=todas; p.until=u; p.fadeAt=f; st.cur=-1;
  const sr=st.el.getBoundingClientRect(), b={x0:Infinity,y0:Infinity,x1:-Infinity,y1:-Infinity};
  for(const o of st.letters){ if(!o.el.textContent.trim()) continue;
    const r=o.el.getBoundingClientRect(), B=baseDaFonte(o.ax.fonte)||0.8, [up,dn]=inkEm(o.el.textContent,o.ax), y=r.top-sr.top+r.height*B;
    b.x0=Math.min(b.x0,r.left-sr.left); b.x1=Math.max(b.x1,r.right-sr.left); b.y0=Math.min(b.y0,y-r.height*up); b.y1=Math.max(b.y1,y+r.height*dn); }
  return { ...b, id:(p.src||{}).id??null, coluna:posDe(p.v)[1], voz:p.v, inicio:p.start, fim:p.end };
}
return {
  leitura, parada,
  carregar(d){ const D=fromDados(d); phrases=D.phrases; TOTAL=D.TOTAL; FXMUref=null; setProfiles(); reiniciar(); },
  render,
  reiniciar,
  medirBase(){ measureBaseline(); },
  fonteAutomatica(voz){ return PROF && PROF[voz] && PROF[voz].estilo==='expressiva' ? 'serif' : 'dito'; }, // pelo modo de falar
  definirAjustes(fn){ ajusteDe=fn; reiniciar(); },
  definirMovimentoReduzido(sim){ reduce=!!sim; },
  get movimentoReduzido(){ return reduce; },
  repintar(){ stages.forEach(st=>{ if(st.cur>=0) tintar(st,phrases[st.cur]); }); }, // o vídeo por trás já foi visto, ou mudou
  definirCor(c){ COR.modo=c.modo||'voz'; COR.tinta=c.tinta||'auto'; if(c.unica) COR.unica=c.unica; reiniciar(); },
  duracao(){ return TOTAL; },
  fraseEm(t){ const i=phraseAt(t); return i>=0 ? (phrases[i].src||{}).id ?? null : null; },
  get frases(){ return phrases; },
  palco: stages[0],
};
}
