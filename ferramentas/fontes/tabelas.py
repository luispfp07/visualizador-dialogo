"""As medidas que js/fontes.js guarda de cada derivada: espessura da haste por peso e até onde a tinta chega (em altura de letra).
uso: python3 tabelas.py PASTA   (a pasta onde o todas.sh deixou as fontes)"""
import sys, os
import numpy as np
from fontTools.ttLib import TTFont
from fontTools.pens.boundsPen import BoundsPen
from fontTools.pens.recordingPen import DecomposingRecordingPen
C = dict(MA='ÀÁÂÃÉÊÍÓÔÕÚ', M='ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789?!', ma='àáâãéêíóôõúñ', asc='bdfhklt"“”', ij='ij', x='acemnorsuvwxz', desc='gjpqyçQÇ,;')
for nome in 'Cursiva Mao Maquina Contraste Gotica Deco BD Digital'.split():
    f = TTFont(os.path.join(sys.argv[1], f'Dito{nome}.woff2')); cm = f.getBestCmap(); lo, _, hi = next((a.minValue, a.defaultValue, a.maxValue) for a in f['fvar'].axes if a.axisTag == 'wght'); u = f['head'].unitsPerEm; r = {}; h = []
    for w, d in ((400, 100), (hi, 100), (hi, 150), (hi, 62)):
        gs = f.getGlyphSet(location=dict(wght=w, wdth=d))
        for k, s in C.items():
            for ch in s:
                b = BoundsPen(gs); gs[cm[ord(ch)]].draw(b)
                if b.bounds: r[k] = max(r.get(k, 0), (-b.bounds[1] if k == 'desc' else b.bounds[3]) / u)
    def haste(gs, ch):
        p = DecomposingRecordingPen(gs); gs[cm[ord(ch)]].draw(p); b = BoundsPen(gs); gs[cm[ord(ch)]].draw(b); y = b.bounds[1] + .33 * (b.bounds[3] - b.bounds[1]) + .3; xs = []; a = z = None
        def seg(p0, p1):
            if (p0[1] > y) != (p1[1] > y): xs.append(p0[0] + (y - p0[1]) / (p1[1] - p0[1]) * (p1[0] - p0[0]))
        for op, q in p.value:
            if op == 'moveTo': a = z = q[0]
            elif op == 'lineTo': seg(a, q[0]); a = q[0]
            elif op == 'qCurveTo':
                pts = [a, *q]
                for i in range(1, len(pts) - 1):
                    c = pts[i]; e = pts[i + 1] if i == len(pts) - 2 else ((c[0] + pts[i+1][0]) / 2, (c[1] + pts[i+1][1]) / 2); ant = a
                    for t in np.linspace(0, 1, 9)[1:]: g = ((1-t)**2 * a[0] + 2*t*(1-t)*c[0] + t*t*e[0], (1-t)**2 * a[1] + 2*t*(1-t)*c[1] + t*t*e[1]); seg(ant, g); ant = g
                    a = e
            elif op == 'closePath': seg(a, z)
        return (max(xs) - min(xs)) / u
    for w in sorted({lo, 300, 400, 550, hi} if lo < 290 else {lo, 400, 550, hi}):
        gs = f.getGlyphSet(location=dict(wght=w)); h.append([round(w), round(min(haste(gs, 'l'), haste(gs, 'I') if nome != 'Maquina' else 9), 3)])
    print(nome, h, [round(r[k] + .01, 2) for k in ('MA', 'M', 'ma', 'asc', 'ij', 'x', 'desc')], round(os.path.getsize(os.path.join(sys.argv[1], f'Dito{nome}.woff2')) / 1024), 'KB')
