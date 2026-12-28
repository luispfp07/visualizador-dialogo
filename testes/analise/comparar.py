# Compara um .dialogo.json feito no browser com o do caderno (corrigido à mão).
# Uso: python3 comparar.py BROWSER.json REFERENCIA.json
import json, sys, re, itertools
import difflib
A = json.load(open(sys.argv[1])); B = json.load(open(sys.argv[2]))
norm = lambda s: re.sub(r"[^\w']", "", s.lower())
wa = [(w, f) for f in A['frases'] for w in f['palavras']]
wb = [(w, f) for f in B['frases'] for w in f['palavras']]
ta = [norm(w['texto']) for w, _ in wa]; tb = [norm(w['texto']) for w, _ in wb]
sm = difflib.SequenceMatcher(None, tb, ta, autojunk=False)
# WER aproximado (substituições + inserções + apagamentos / palavras da referência)
erros = sum(max(i2 - i1, j2 - j1) for op, i1, i2, j1, j2 in sm.get_opcodes() if op != 'equal')
print(f"transcrição: {len(ta)} palavras (referência {len(tb)}), WER ≈ {100 * erros / len(tb):.1f}%")
pares = [(i, j) for blk in sm.get_matching_blocks() for i, j in zip(range(blk.a, blk.a + blk.size), range(blk.b, blk.b + blk.size))]
dt = sorted(abs(wa[j][0]['inicio'] - wb[i][0]['inicio']) for i, j in pares)
print(f"tempo do início da palavra: mediana {dt[len(dt)//2]:.2f} s, p90 {dt[int(len(dt)*.9)]:.2f} s")
# vozes: melhor correspondência de rótulos
va = sorted({wa[j][1]['voz'] for _, j in pares}); vb = sorted({wb[i][1]['voz'] for i, _ in pares})
best = 0
for perm in itertools.permutations(va, min(len(va), len(vb))):
    m = dict(zip(perm, vb)); best = max(best, sum(m.get(wa[j][1]['voz']) == wb[i][1]['voz'] for i, j in pares) / len(pares))
print(f"quem fala: {100 * best:.0f}% das palavras (vozes browser {va}, referência {vb})")
# emoção por frase (frase da referência ↔ frase do browser com a 1.ª palavra igual)
fa = {}; 
for i, j in pares: fa.setdefault(id(wb[i][1]), (wb[i][1], wa[j][1]))
iguais = sum(x['emocao'] == y['emocao'] for x, y in fa.values())
print(f"emoção: igual em {iguais} de {len(fa)} frases")
# intensidade por palavra
import statistics
ia = [wa[j][0]['intensidade'] for i, j in pares]; ib = [wb[i][0]['intensidade'] for i, j in pares]
print(f"intensidade por palavra: correlação {statistics.correlation(ia, ib):.2f}, diferença média {statistics.mean(abs(x - y) for x, y in zip(ia, ib)):.2f}")
print(f"frases: browser {len(A['frases'])}, referência {len(B['frases'])}; momentos: browser {sum(w['momento'] for w, _ in wa)}, referência {sum(w['momento'] for w, _ in wb)}; sussurros: browser {sum(bool(f.get('sussurro')) for f in A['frases'])}, referência {sum(bool(f.get('sussurro')) for f in B['frases'])}")
print("modo de falar:", [(v.get('id'), v.get('modo', {}).get('estilo')) for v in A.get('vozes', [])], 'ref', [(v.get('id'), v.get('modo', {}).get('estilo')) for v in B.get('vozes', [])])
print("tempos (s):", A['origem'].get('tempos_processamento_s'))
