"""Gera js/motor/motor.js a partir do <script> da demo v40 (que não se altera).
A lógica do lettering fica igual; só se trocam as ligações à página da demo por um palco dado
e os interruptores/slider globais por ajustes por frase (multiplicadores que valem 1 na origem).
Cada troca tem de acontecer o número exato de vezes previsto, senão o script para.
Uso: python3 extrair_motor.py [caminho/vozes_v40.html]"""
import re, sys, pathlib

# Desde 28 de dezembro de 2026 o motor edita-se à mão: gerá-lo outra vez apagava as emoções atuais.
if '--apagar-o-motor-atual' not in sys.argv:
    sys.exit('Parado: js/motor/motor.js já não é gerado. Correr isto apagava as receitas de emoção atuais.\n'
             'Edita js/motor/motor.js à mão. (Para gerar mesmo assim: --apagar-o-motor-atual)')
sys.argv.remove('--apagar-o-motor-atual')

AQUI = pathlib.Path(__file__).resolve().parent
V40 = pathlib.Path(sys.argv[1]) if len(sys.argv) > 1 else AQUI.parents[2] / 'expressividade/demo-v40/vozes_v40.html'
SAIDA = AQUI.parent / 'js/motor/motor.js'

html = V40.read_text(encoding='utf-8')
ini = html.index('(function(){\n') + len('(function(){\n')
fim = html.index('// ---------- Transcrição e correção ----------')
src = html[ini:fim]

def troca(antigo, novo, n=1, regex=False):
    global src
    if regex:
        achados = len(re.findall(antigo, src))
        assert achados == n, f'esperava {n}× {antigo!r}, encontrei {achados}'
        src = re.sub(antigo, novo, src)
    else:
        achados = src.count(antigo)
        assert achados == n, f'esperava {n}× {antigo!r}, encontrei {achados}'
        src = src.replace(antigo, novo)

def corta_funcao(cabeca, novo):
    """substitui a função inteira que começa por `cabeca` (até à chaveta que a fecha)"""
    global src
    i = src.index(cabeca); j = src.index('{', i); d = 0
    for k in range(j, len(src)):
        d += {'{': 1, '}': -1}.get(src[k], 0)
        if d == 0: break
    src = src[:i] + novo + src[k + 1:]

# 1. palco: um só, dado por quem chama
i = src.index('const stagesEl = document.getElementById'); j = src.index('\nfunction renderChips')
src = src[:i] + '''const stages = MODES.map(mode=>{
  palco.classList.add('stage'); palco.innerHTML='<div class="goo"><div class="block"></div></div>';
  const st={mode, el:palco, wrap:palco.querySelector('.goo'), block:palco.querySelector('.block'), cur:-1, letters:[], out:null, mt:null};
  new ResizeObserver(()=>{ if(st.cur>=0) layout(st, phrases[st.cur]); }).observe(st.el);
  return st;
});
''' + src[j:]
corta_funcao('function renderChips(){', 'function renderChips(){}')

# 2. fim do render: a página da demo atualizava a transcrição e a barra do tempo
troca('''  wordEls.forEach(({el,w})=>{ el.classList.toggle('on', tt>=w.start && tt<w.end+0.08); el.classList.toggle('said', tt>=w.end); });
  timeEl.textContent=tt.toFixed(1).replace('.',',')+' s';
  scrub.value=tt;''', '  if(opcoes.aoRender) opcoes.aoRender(tt, pi);')

# 3. expressividade: o slider global E passa a vir do ajuste da frase
troca(r"\bE\b(?!:')", 'Ep(p)', n=21, regex=True)          # todos os usos têm a frase p à mão (fica de fora a chave E:'bl' do POS9)
troca('let Ep(p) = 0.75;', 'const Ep = p => p ? AJ(p).expressividade : AJ0.expressividade;')

# 4. letterStyle: um multiplicador por característica da voz (1 na origem = igual à v40)
troca('  const e = Ep(p)*kPerfil(p);', '  const aj = AJ(p), e = aj.expressividade*kPerfil(p), eI = e*aj.intensidade, eR = e*aj.ritmo, eE = e*aj.emocao, eM = e*aj.melodia;')
troca("let wght = poster ? lerp(430, ri<0.5 ? lerp(160,430,ri*2) : lerp(430,1000,(ri-0.5)*2), e) : 430 + (ri-0.5)*2*420*e;",
      "let wght = poster ? lerp(430, ri<0.5 ? lerp(160,430,ri*2) : lerp(430,1000,(ri-0.5)*2), eI) : 430 + (ri-0.5)*2*420*eI;")
troca('let wdth = 100 + (0.5-p.rate)*2*50*e;', 'let wdth = 100 + (0.5-p.rate)*2*50*eR;')
troca('let track = clamp((0.5-p.rate)*0.14*e, -0.01, 0.12);', 'let track = clamp((0.5-p.rate)*0.14*eR, -0.01, 0.12);')
troca('const MX = mixOf(p), A_ = k=>(MX[k]||0)*e;', 'const MX = mixOf(p), A_ = k=>(MX[k]||0)*eE;')
troca('const F = fluOf(p); // 0–0.2', 'const F = aj.fluidez ?? fluOf(p); // 0–0.2')
troca('*clamp((dur-0.45)/0.5,0,1)*e;', '*clamp((dur-0.45)/0.5,0,1)*eM;')

troca('const C = lerp(0.1, 1.5, Ep(p));', 'const C = lerp(0.1, 1.5, Ep(p))*AJ(p).intensidade;')  # intensidade = peso + tamanho (B6)

# 5. efeitos: força 0–1 por frase em vez dos interruptores
troca('const FX={massa:true, letra:true, atr:true, ana:true, sus:true};',
      "const FXk = (p,k) => p ? AJ(p).efeitos[k] : AJ0.efeitos[k];")
troca("  if(!FX.massa) return [0,0];", "  const kM=FXk(p,'massa'); if(!(kM>0)) return [0,0];")
troca('*Math.exp(-dt*7)*Math.sin(dt*15);', '*Math.exp(-dt*7)*Math.sin(dt*15)*kM;')
troca('const SUS=FX.sus?fxSus(p):0;', "const SUS=fxSus(p)*FXk(p,'sussurro');")
troca('if(FX.atr && np.v!==op_.v', "if(FXk(np,'atropelo')>0 && np.v!==op_.v")
troca('} else if(FX.ana && fxPrefix(op_,np)', "} else if(FXk(np,'anafora')>0 && fxPrefix(op_,np)")
troca('if(o.ana && FX.ana) s=Math.max(s,5);', "if(o.ana && FXk(p,'anafora')>0) s=Math.max(s,5);")
troca('if(o.ana && FX.ana){', "if(o.ana && FXk(p,'anafora')>0){")
troca("if(poster && FX.letra && o.li===o.w.hold && !reduce){ const pr=clamp((tt-o.w.start)/Math.max(0.12,o.w.end-o.w.start),0,1), e2=1-(1-pr)*(1-pr);",
      "if(poster && FXk(p,'letra')>0 && o.li===o.w.hold && !reduce){ const pr=clamp((tt-o.w.start)/Math.max(0.12,o.w.end-o.w.start),0,1), e2=(1-(1-pr)*(1-pr))*FXk(p,'letra');")
troca('if(FX.massa && o.w.int>=Math.max(0.6,fxMu(p.v)+0.18)){ const ws2=tt-o.w.start; if(ws2>=0&&ws2<0.5) a={...a, wght:clamp(a.wght+140*Math.exp(-ws2*9),100,1000)}; }',
      "if(FXk(p,'massa')>0 && o.w.int>=Math.max(0.6,fxMu(p.v)+0.18)){ const ws2=tt-o.w.start; if(ws2>=0&&ws2<0.5) a={...a, wght:clamp(a.wght+140*FXk(p,'massa')*Math.exp(-ws2*9),100,1000)}; }")
# 6. movimento reduzido: a preferência do sistema só vale para a pré-visualização; a exportação pede movimento completo
troca("const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;", "let reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;")
assert 'FX.' not in src and 'wordEls' not in src and 'scrub' not in src, 'ficou uma ligação à página da demo'

CABECA = '''// GERADO por ferramentas/extrair_motor.py a partir do <script> da demo v40 (vozes_v40.html). Não editar à mão:
// mudar o extrator e voltar a gerar. A lógica é a da v40; os ajustes por frase valem 1 na origem (paridade testada).
import { ORIGEM } from '../ajustes.js';

export function criarMotor(palco, opcoes = {}) {
const AJ0 = ORIGEM;
let ajusteDe = null;
const AJ = p => { if(!ajusteDe) return AJ0; if(!p._aj) p._aj = ajusteDe(p.src || {voz:p.v}); return p._aj; };
'''
RODAPE = '''
function reiniciar(){
  phrases.forEach(p=>{ p._aj=null; });
  stages.forEach(st=>{ st.cur=-1; st.block.innerHTML=''; st.letters=[]; if(st.out){st.out.block.remove(); st.out=null;} st.mt=null; if(st.ghost){st.ghost.remove(); st.ghost=null;} st.block.style.transform=''; });
}
return {
  carregar(d){ const D=fromDados(d); phrases=D.phrases; TOTAL=D.TOTAL; FXMUref=null; setProfiles(); reiniciar(); },
  render,
  reiniciar,
  medirBase(){ measureBaseline(); },
  definirAjustes(fn){ ajusteDe=fn; reiniciar(); },
  definirMovimentoReduzido(sim){ reduce=!!sim; },
  get movimentoReduzido(){ return reduce; },
  definirCor(c){ COR.modo=c.modo||'voz'; if(c.unica) COR.unica=c.unica; reiniciar(); },
  duracao(){ return TOTAL; },
  fraseEm(t){ const i=phraseAt(t); return i>=0 ? (phrases[i].src||{}).id ?? null : null; },
  get frases(){ return phrases; },
  palco: stages[0],
};
}
'''
SAIDA.parent.mkdir(parents=True, exist_ok=True)
SAIDA.write_text(CABECA + src + RODAPE, encoding='utf-8')
print('escrito', SAIDA, len(CABECA + src + RODAPE), 'bytes')
