"""Tira de uma fonte variável os pontos que se adivinham pelos vizinhos (erro até 1 unidade em 2048) e mede o desvio real nas posições que o motor usa.
uso: python3 aligeirar.py ORIGEM.woff2 DESTINO.woff2"""
import sys, random
from fontTools.ttLib import TTFont
from fontTools.pens.recordingPen import DecomposingRecordingPen
src, dst = sys.argv[1:3]; f = TTFont(src); gl, gv, hm = f['glyf'], f['gvar'], f['hmtx'].metrics
for n in f.getGlyphOrder():
    co, ct = gl._getCoordinatesAndControls(n, hm)
    for tv in gv.variations.get(n, []): tv.optimize(co, ct.endPts, tolerance=1)
f.flavor = 'woff2'; f.save(dst)
a, b = TTFont(src), TTFont(dst); eixos = {x.axisTag: (x.minValue, x.defaultValue, x.maxValue) for x in a['fvar'].axes}; random.seed(1); pior = []
usa = {'ROND': 20, 'WOBL': 35}
for _ in range(24):
    loc = {t: random.choice([lo, d, min(hi, usa.get(t, hi)), random.uniform(lo, min(hi, usa.get(t, hi)))]) for t, (lo, d, hi) in eixos.items()}; A, B = a.getGlyphSet(location=loc), b.getGlyphSet(location=loc)
    for ch in 'aegmnosrtRSGBQç8&ãÕ':
        n = a.getBestCmap()[ord(ch)]; p, q = DecomposingRecordingPen(A), DecomposingRecordingPen(B); A[n].draw(p); B[n].draw(q)
        for (_, x), (_, y) in zip(p.value, q.value):
            for u, v in zip(x, y): pior.append(max(abs(u[0] - v[0]), abs(u[1] - v[1])))
pior.sort(); print(dst, 'desvio (milésimos da altura da letra): mediana', round(pior[len(pior) // 2] / 2.048, 2), '99%', round(pior[int(len(pior) * .99)] / 2.048, 2), 'máximo', round(pior[-1] / 2.048, 2))
