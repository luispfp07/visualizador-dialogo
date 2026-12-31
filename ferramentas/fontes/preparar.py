"""Prepara uma fonte livre para o build_dito.py: eixos iguais em todas (wght, wdth 62-150), altura igual à da Dito, letras sem peças compostas.
Onde a fonte de origem não chega na largura, a letra é desenhada mais estreita (ou larga) a partir de um peso
mais grosso (ou fino) da própria fonte, para a haste não emagrecer: nunca é só espalmar a letra.
uso: python3 preparar.py ORIGEM.woff2 DESTINO.ttf "eixo:valor,..." [min_wdth max_wdth]"""
import sys, os, copy; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from engrossar import Letra, espessura, peso_de
from fontTools.ttLib import TTFont, newTable
from fontTools.ttLib.tables._g_v_a_r import TupleVariation
from fontTools.ttLib.tables._f_v_a_r import Axis
from fontTools.ttLib.tables import ttProgram
from fontTools.ttLib.tables._g_l_y_f import Glyph, GlyphCoordinates
from fontTools.varLib import instancer
from fontTools.varLib.models import VariationModel, normalizeLocation
from fontTools import subset
UNI = [*range(0x20,0x7f),*range(0xa0,0x100),0x152,0x153,0x2013,0x2014,*range(0x2018,0x201f),0x2026,0x2039,0x203a,0x20ac]
UPM, CAP, XH, ASC, DESC = 2048, .712, .514, 1900, -500   # medidas da Dito
src, dst, pins = sys.argv[1:4]
FINO, PRETO = (float(sys.argv[6]), float(sys.argv[7])) if len(sys.argv) > 7 else (.32, .11)   # até onde se afina e engrossa a partir do original
WMIN, WMAX = (float(sys.argv[4]), float(sys.argv[5])) if len(sys.argv) > 5 else (62, 150)
f0 = TTFont(src)
o = subset.Options(); o.layout_features = ['kern','mark','mkmk','ccmp']; o.hinting = False; o.notdef_outline = True; o.name_IDs = ['*']; o.glyph_names = True
s = subset.Subsetter(o); s.populate(unicodes=UNI); s.subset(f0)
estatica = 'fvar' not in f0
eixos = {'wght': (100, 400, 900)} if estatica else {a.axisTag: (a.minValue, a.defaultValue, a.maxValue) for a in f0['fvar'].axes}
pin = {k: float(v) for k, v in (p.split(':') for p in pins.split(',') if p)}
for t in eixos: pin.setdefault(t, eixos[t][1]) if t not in ('wght','wdth') else None
f0 = instancer.instantiateVariableFont(f0, pin, inplace=False) if pin and not estatica else f0
lo, _, hi = eixos['wght']; nat = eixos.get('wdth'); dlo, dhi = (nat[0], nat[2]) if nat else (100, 100)
ordem = f0.getGlyphOrder(); memo = {}
def inst(w, d):
    k = (round(w, 1), round(d, 1))
    if estatica: k = (k[0], 100.0)
    if k not in memo and estatica: memo[k] = (copy.deepcopy(f0) if not memo else f0, desenhar(espessura(k[0]) * U0 / ESC))
    if k not in memo:
        f = instancer.instantiateVariableFont(f0, {'wght': k[0], **({'wdth': k[1]} if nat else {})}, inplace=False)
        gl, hm = f['glyf'], f['hmtx'].metrics; r = {}
        for n in ordem:
            g = gl[n]; av, lsb = hm[n]
            if g.numberOfContours == 0: r[n] = (None, None, None, av); continue
            c, e, fl = g.getCoordinates(gl); dx = lsb - min(p[0] for p in c)
            r[n] = ([(x + dx * 0, y) for x, y in c], list(e), bytes(fl), av)
        memo[k] = (f, r)
    return memo[k]
def haste(g):   # espessura horizontal da haste do 'l' a meia altura do x
    pts, ends, _, _ = g; ys = [p[1] for p in pts]; y = min(ys) + .33 * (max(ys) - min(ys)) + .37; xs = []; a = 0
    for e in ends:
        c = pts[a:e+1]; a = e + 1
        for i, p in enumerate(c):
            q = c[(i+1) % len(c)]
            if (p[1] > y) != (q[1] > y): xs.append(p[0] + (y - p[1]) / (q[1] - p[1]) * (q[0] - p[0]))
    return max(xs) - min(xs)
cm = f0.getBestCmap(); L = cm[ord('l')]
U0 = f0['head'].unitsPerEm
if estatica:   # só há um desenho: os outros pesos nascem dele
    gl0, hm0 = f0['glyf'], f0['hmtx'].metrics; orig = {}
    for n in ordem:
        g = gl0[n]
        orig[n] = (None, None, None, hm0[n][0]) if g.numberOfContours == 0 else (*(lambda c, e, fl: ([tuple(p) for p in c], list(e), bytes(fl)))(*g.getCoordinates(gl0)), hm0[n][0])
    if haste(orig[cm[ord('I')]]) < .7 * haste(orig[L]): L = cm[ord('I')]   # fontes só de maiúsculas
    H0 = haste(orig[L]); alto = lambda ch: max(p[1] for p in orig[cm[ord(ch)]][0])
    letras = {n: Letra(p, e, fl, H0, U0, [(0, -1), (alto('x'), 1), (alto('H'), 1)]) for n, (p, e, fl, av) in orig.items() if p}
    def desenhar(t):
        r = {}
        for n, (p, e, fl, av) in orig.items():
            if not p: r[n] = (p, e, fl, av); continue
            P, dx = letras[n].peso(t); r[n] = ([(x + dx, y) for x, y in P], e, fl, max(0, av + 2 * dx) if av else 0)
        return r
    ESC = (CAP / alto('H') + XH / alto('x')) / 2 * U0; h0 = H0 / U0 * ESC;   # a haste conta-se já à altura da Dito
    w0 = peso_de(h0); lo, hi = round(max(100 if h0 < .06 else 150, peso_de(h0 * FINO))), round(min(900, peso_de(h0 + PRETO))); hi = max(hi, round(w0)); print('haste', round(h0, 3), 'peso de origem', round(w0), 'vai de', lo, 'a', hi)
def master(w, d):
    dn = max(dlo, min(dhi, d)); k = d / dn
    if abs(k - 1) < 1e-6: return inst(w, dn)[1]
    alvo = haste(inst(w, dn)[1][L]); alvo *= k ** .35    # a letra estreita também é um pouco mais fina, como nas famílias desenhadas
    a, b = lo, hi
    for _ in range(9):
        m = (a + b) / 2
        if haste(inst(m, dn)[1][L]) * k < alvo: a = m
        else: b = m
    w2 = max(lo, min(hi, (a + b) / 2)); r = inst(w2, dn)[1]
    return {n: (None if p is None else [(x * k, y) for x, y in p], e, fl, av * k) for n, (p, e, fl, av) in r.items()}
defw = 400 if lo <= 400 <= hi else lo if lo > 400 else hi

WS = sorted({lo, defw, hi, *([700] if lo < 700 < hi - 60 else []), *([250] if lo < 180 else []), *([round(w0)] if estatica and all(abs(w0 - x) > 40 for x in (lo, defw, hi, 700)) else [])}); DS = sorted({WMIN, 100, WMAX, *(x for x in (dlo, dhi) if WMIN < x < WMAX)})
ax = {'wght': (lo, defw, hi), 'wdth': (WMIN, 100, WMAX)}
locs = [dict(wght=w, wdth=d) for w in WS for d in DS]
Ms = [master(l['wght'], l['wdth']) for l in locs]
model = VariationModel([{k: v for k, v in normalizeLocation(l, ax).items() if v} for l in locs], axisOrder=['wght', 'wdth'])
base = inst(defw, max(dlo, min(dhi, 100)))[0]
top = lambda ch: max(p[1] for p in Ms[locs.index(dict(wght=defw, wdth=100))][cm[ord(ch)]][0])
E = ((CAP * UPM / top('H')) + (XH * UPM / top('x'))) / 2
out = base; gl = out['glyf']; gv = newTable('gvar'); gv.version = 1; gv.reserved = 0; gv.variations = {}
for n in ordem:
    P = [M[n] for M in Ms]; vec = []
    for p, e, fl, av in P:
        vec.append([(x * E, y * E) for x, y in (p or [])] + [(0, 0), (av * E, 0), (0, 0), (0, 0)])
    import numpy as np
    ds = model.getDeltas([np.array(v) for v in vec]); d0 = ds[0]
    g = Glyph(); g.numberOfContours = 0
    if P[0][0] is not None:
        assert len({len(v) for v in vec}) == 1, n
        g.numberOfContours = len(P[0][1]); g.coordinates = GlyphCoordinates([(round(x), round(y)) for x, y in d0[:-4]]); g.flags = bytearray(b & 1 for b in P[0][2]); g.endPtsOfContours = P[0][1]
        g.program = ttProgram.Program(); g.program.fromBytecode(b''); g.recalcBounds(gl)
    gl.glyphs[n] = g; out['hmtx'].metrics[n] = (round(d0[-3][0]), g.xMin if P[0][0] is not None else 0)
    gv.variations[n] = [TupleVariation(sup, [(round(x), round(y)) for x, y in d]) for sup, d in zip(model.supports[1:], ds[1:]) if np.abs(d).max() >= .5]
out['gvar'] = gv
fv = newTable('fvar'); fv.instances = []; fv.axes = []
for t, nome in (('wght', 'Weight'), ('wdth', 'Width')):
    a = Axis(); a.axisTag = t; a.minValue, a.defaultValue, a.maxValue = ax[t]; a.axisNameID = out['name'].addMultilingualName({'en': nome}, out, minNameID=256); fv.axes.append(a)
out['fvar'] = fv
k = E
if 'GPOS' in out:  # espaços entre pares na nova escala
    from fontTools.ttLib.scaleUpem import scale_upem  # noqa: só para a mesma conta das tabelas
    from fontTools.ttLib.tables import otTables as ot
    def vis(x, seen=set()):
        if isinstance(x, list): [vis(i) for i in x]
        elif isinstance(x, ot.ValueRecord) or type(x).__name__ == 'ValueRecord':
            for q in ('XAdvance','XPlacement','YAdvance','YPlacement'):
                if hasattr(x, q): setattr(x, q, round(getattr(x, q) * k))
        elif type(x).__name__ == 'Anchor': x.XCoordinate = round(x.XCoordinate * k); x.YCoordinate = round(x.YCoordinate * k)
        elif hasattr(x, '__dict__'): [vis(v) for v in vars(x).values() if not isinstance(v, (int, str, float))]
    out['GPOS'].ensureDecompiled(recurse=True) if hasattr(out['GPOS'], 'ensureDecompiled') else None
    vis(out['GPOS'].table.LookupList)
out['head'].unitsPerEm = UPM
h, os2 = out['hhea'], out['OS/2']; h.ascent, h.descent, h.lineGap = ASC, DESC, 0
os2.sTypoAscender, os2.sTypoDescender, os2.sTypoLineGap, os2.usWinAscent, os2.usWinDescent = ASC, DESC, 0, ASC, -DESC
os2.sxHeight, os2.sCapHeight = round(top('x') * E), round(top('H') * E)
for t in ('HVAR','MVAR','avar','STAT','fpgm','prep','cvt ','gasp','hdmx','VDMX','LTSH','DSIG','meta'):
    if t in out: del out[t]
out['name'].names = [n for n in out['name'].names]
out.flavor = None; out.save(dst)
hs = lambda M: round(haste(M[L]) * E / UPM, 3)
print(dst, 'wght', WS, 'wdth', DS, 'escala', round(E * base['head'].unitsPerEm / UPM, 3), 'hastes', {f"{l['wght']:.0f}/{l['wdth']:.0f}": hs(m) for l, m in zip(locs, Ms)})
