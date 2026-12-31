"""Última passagem de uma fonte derivada: espaços entre pares de letras (variam com a largura), larguras em HVAR e ficheiro mais leve.
Se a fonte de origem já traz pares, usam-se os dela; senão medem-se: o branco entre as duas letras compara-se com o de pares sem problema (HH, nn, oo).
uso: python3 acabar.py FONTE.ttf ORIGEM.woff2 DESTINO.woff2 [igual]"""
import sys, itertools, unicodedata
import numpy as np, uharfbuzz as hb
from fontTools.ttLib import TTFont
from fontTools.feaLib.builder import addOpenTypeFeaturesFromString
from fontTools.varLib import hvar
import io
src, orig, dst = sys.argv[1:4]; MODO = sys.argv[4] if len(sys.argv) > 4 else ''
f = TTFont(src); cm = f.getBestCmap(); UPM = f['head'].unitsPerEm
LET = [c for c in map(chr, cm) if c.isalpha() and c not in 'ªºµ']; base = lambda c: unicodedata.normalize('NFD', c)[0]
SIN = [c for c in '.,-–—:;!?…“”‘’"\'«»()' if ord(c) in cm]; todos = LET + SIN

def hbf(tt, **loc):
    b = io.BytesIO(); tt.flavor = None; tt.save(b); F = hb.Font(hb.Face(b.getvalue()));
    if loc: F.set_variations(loc)
    return F
def larg(F, s, kern=True):
    b = hb.Buffer(); b.add_str(s); b.guess_segment_properties(); hb.shape(F, b, {'kern': kern, 'liga': False, 'calt': False}); return sum(p.x_advance for p in b.glyph_positions)
pares = {}
if MODO != 'igual':
    fo = TTFont(orig); esc = f['OS/2'].sCapHeight / next(max(y for x, y in fo['glyf'][fo.getBestCmap()[72]].getCoordinates(fo['glyf'])[0]) for _ in [0]); F = hbf(fo); co = fo.getBestCmap(); tt = [c for c in todos if ord(c) in co]
    if 'GPOS' in fo:
        for a, b in itertools.product(tt, tt):
            k = (larg(F, a + b) - larg(F, a + b, False)) * esc
            if abs(k) >= 6: pares[a, b] = k
    if len(pares) < 150:   # não os traz (ou quase): medir
        F = hbf(f, wght=400, wdth=100); ys = np.arange(-.2, .82, .02) * UPM; perfil = {}
        def poli(c):
            seg = []; cur = [None]; ini = [None]
            def l(p): seg.append((cur[0], p)); cur[0] = p
            def q(x1, y1, x, y):
                a = cur[0]
                for t in (.25, .5, .75, 1): l(((1-t)**2*a[0]+2*t*(1-t)*x1+t*t*x, (1-t)**2*a[1]+2*t*(1-t)*y1+t*t*y))
            d = hb.DrawFuncs(); d.set_move_to_func(lambda x, y, _: (cur.__setitem__(0, (x, y)), ini.__setitem__(0, (x, y)))); d.set_line_to_func(lambda x, y, _: l((x, y))); d.set_quadratic_to_func(lambda a, b, x, y, _: q(a, b, x, y)); d.set_close_path_func(lambda _: l(ini[0])); F.draw_glyph(f.getGlyphID(cm[ord(c)]), d); return seg
        for c in todos:
            s = np.array(poli(base(c) if base(c) in todos else c)); A, B = s[:, 0], s[:, 1]; av = f['hmtx'].metrics[cm[ord(c)]][0]; e, d = [], []
            for y in ys:
                m = (A[:, 1] > y) != (B[:, 1] > y); x = A[m, 0] + (y - A[m, 1]) / (B[m, 1] - A[m, 1]) * (B[m, 0] - A[m, 0]); e.append(x.min() if len(x) else np.inf); d.append(av - x.max() if len(x) else np.inf)
            abre = lambda v: np.minimum.reduce([np.roll(np.array(v), k) + abs(k) * .012 * UPM for k in range(-4, 5)])   # uma ponta também ocupa um pouco acima e abaixo
            perfil[c] = abre(e), abre(d)
        teto = .16 * UPM
        def branco(a, b):
            z = (ys >= -.02 * UPM) & (ys <= (.72 if a.isupper() or b.isupper() or a in 'bdfhklt' or b in 'bdfhklt' else .53) * UPM); g = np.minimum(perfil[a][1] + perfil[b][0], teto)[z]; return g.mean(), (perfil[a][1] + perfil[b][0]).min()
        ref = {k: np.mean([branco(*p)[0] for p in v]) for k, v in dict(M=('HH', 'HO', 'OH', 'OO'), m=('nn', 'no', 'on', 'oo'), x=('Hn', 'Ho', 'On', 'Oo')).items()}
        for a, b in itertools.product(todos, todos):
            if a in SIN and b in SIN: continue
            r = ref['M' if a.isupper() and (b.isupper() or b in SIN) or a in SIN and b.isupper() else 'x' if a.isupper() or b.isupper() else 'm']; g, mi = branco(a, b); k = (r - g) * .75
            k = max(k, -.13 * UPM, .035 * UPM - mi) if k < 0 else min(k, .02 * UPM) * .5   # nunca se tocam
            if abs(k) >= (.012 if k < 0 else .008) * UPM: pares[a, b] = k
    # um só valor por grupo de linhas iguais: o ficheiro fica pequeno
    G = lambda c: cm[ord(c)]; linhas = {}
    for (a, b), k in pares.items(): linhas.setdefault((a, round(k / 8) * 8), []).append(b)
    juntos = {}
    for (a, k), bs in linhas.items():
        if k: juntos.setdefault((k, tuple(sorted(set(map(G, bs))))), set()).add(G(a))
    fea = ['languagesystem DFLT dflt;', 'languagesystem latn dflt;', 'feature kern {']
    for (k, bs), as_ in sorted(juntos.items(), key=lambda x: str(x)): fea += [f"  enum pos [{' '.join(sorted(as_))}] [{' '.join(bs)}] (wdth=62:{round(k*.66)} wdth=100:{k} wdth=150:{round(k*1.35)});"]
    if pares: addOpenTypeFeaturesFromString(f, '\n'.join(fea + ['} kern;']))
gl, gv, hm = f['glyf'], f['gvar'], f['hmtx'].metrics
for n in f.getGlyphOrder():   # tira o que se adivinha pelos pontos vizinhos, com um erro de meio milésimo da altura da letra
    co, ct = gl._getCoordinatesAndControls(n, hm)
    for tv in gv.variations.get(n, []): tv.optimize(co, ct.endPts, tolerance=1)
hvar.add_HVAR(f)
f.flavor = 'woff2'; f.save(dst); print(dst, 'pares', len(pares))
