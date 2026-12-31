"""Faz uma fonte variável (wght, wdth, YTLC, YTUC) a partir de um só desenho: cada posição dos eixos é a letra redesenhada por letra.py.
wght segue a espessura da haste da Dito; YTLC e YTUC são a altura das minúsculas e das maiúsculas, com os números da Dito.
uso: python3 preparar.py ORIGEM.woff2 DESTINO.ttf HASTE_FINA HASTE_PRETA [ligada|igual]   (hastes em altura de letra)
  ligada: manuscrita ligada, as pontas que unem as letras não encurtam · igual: todas as letras com a mesma largura (máquina de escrever)"""
import sys, os, unicodedata; os.environ.setdefault('OPENBLAS_NUM_THREADS', '1'); sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from multiprocessing import Pool
import numpy as np
from letra import Letra
from fontTools.ttLib import TTFont, newTable
from fontTools.ttLib.tables._g_v_a_r import TupleVariation
from fontTools.ttLib.tables._f_v_a_r import Axis
from fontTools.ttLib.tables import ttProgram
from fontTools.ttLib.tables._g_l_y_f import Glyph, GlyphCoordinates
from fontTools.varLib.models import VariationModel, normalizeLocation
from fontTools import subset
UNI = [*range(0x20, 0x7f), *range(0xa0, 0x100), 0x152, 0x153, 0x2013, 0x2014, *range(0x2018, 0x201f), 0x2026, 0x2039, 0x203a, 0x20ac]
UPM, CAP, XH, ASC, DESC = 2048, .712, .514, 1900, -500   # medidas da Dito
ESCALA = [(100, .012), (200, .035), (400, .095), (700, .165), (900, .22), (1000, .25)]   # wght -> haste (em)
espessura = lambda w: float(np.interp(w, *zip(*ESCALA))); peso_de = lambda t: float(np.interp(t, [b for _, b in ESCALA], [a for a, _ in ESCALA]))
src, dst, FINA, PRETA = sys.argv[1], sys.argv[2], float(sys.argv[3]), float(sys.argv[4]); MODO = sys.argv[5] if len(sys.argv) > 5 else ''

f = TTFont(src); o = subset.Options(); o.layout_features = []; o.hinting = False; o.notdef_outline = True; o.name_IDs = ['*']; o.glyph_names = True
s = subset.Subsetter(o); s.populate(unicodes=UNI); s.subset(f); gl, hm, cm = f['glyf'], f['hmtx'].metrics, f.getBestCmap(); ordem = f.getGlyphOrder()
car = {}   # glifo -> letra que representa
for c, n in sorted(cm.items()): car.setdefault(n, chr(c))
def pts(n): c, e, fl = gl[n].getCoordinates(gl); return np.array(c, float), list(e), [b & 1 for b in fl]
topo = lambda ch: pts(cm[ord(ch)])[0][:, 1].max(); E = (CAP / topo('H') + XH / topo('x')) / 2; xh, cap = topo('x') * E, topo('H') * E
def haste(ch):   # a um terço da altura, de lado a lado
    c, e, _ = pts(cm[ord(ch)]); c = c * E; y = c[:, 1].min() + .33 * np.ptp(c[:, 1]) + 1e-4; xs = []; a = 0
    for q in e:
        k = c[a:q+1]; a = q + 1; r = np.roll(k, -1, 0); m = (k[:, 1] > y) != (r[:, 1] > y); xs += list(k[m, 0] + (y - k[m, 1]) / (r[m, 1] - k[m, 1]) * (r[m, 0] - k[m, 0]))
    return max(xs) - min(xs)
H = haste('l'); H = haste('I') if haste('I') < .7 * H else H; w0 = round(peso_de(H)); lo, hi = round(peso_de(FINA)), round(peso_de(PRETA))
print(dst, 'haste', round(H, 3), 'peso de origem', w0, 'de', lo, 'a', hi)
ax = dict(wght=(lo, 400, hi), wdth=(62, 100, 150), YTLC=(416, 514, 570), YTUC=(528, 712, 760))
WS = sorted({lo, 400, hi} | ({w0} if min(abs(w0 - x) for x in (lo, 400, hi)) > 25 else set())); D0 = dict(wdth=100, YTLC=514, YTUC=712)
LOCS = [dict(D0, wght=w, wdth=d) for w in WS for d in (62, 100, 150) if d == 100 or w in (lo, 400, hi)] + [dict(D0, wght=w, **{t: v}) for t in ('YTLC', 'YTUC') for v in (ax[t][0], ax[t][2]) for w in (lo, 400, hi)]
PONTOS = set('ij.:;…!?¡¿ïëüöäÏËÜÖÄ·÷')
def alturas(ch, l, topo_l):
    """a altura-x (ou a das maiúsculas) muda sozinha; as hastes compridas e as pernas ficam onde estavam"""
    if len(ch) != 1 or not ch.isalpha() or ch in 'ªº': return 1, None
    z, k = (xh, l['YTLC'] / 514) if ch.islower() else (cap, l['YTUC'] / 712)
    if k == 1: return 1, None
    alta = ch.islower() and topo_l > z + .1
    return k, lambda y: np.where(y <= 0, y, np.where(y <= z, y * k, np.interp(y, [z, topo_l], [z * k, topo_l]) if alta else y + z * (k - 1)))
TS = sorted({espessura(w): None for w in (lo, 400, hi)} | {H: None})
def desenhos(L):
    """a letra em cada espessura, à largura normal, e se alguma ficou com defeito"""
    d = {}; pior = 0
    for t in TS:
        if abs(t - H) < .004: d[t] = L.p; continue
        d[t], n = L.redesenhar(t, script=MODO == 'ligada', mono=MODO == 'igual'); pior = max(pior, n)
    if min(d) < .095 < H - .004 and .095 in d:   # entre a fina e a original o peso normal também pode ser só o meio caminho
        a, b = min(d), H; P = d[a] + (d[b] - d[a]) * (.095 - a) / (b - a)
        if L.nota(d[.095], .095) > L.nota(P, .095) + .3: d[.095] = P
    return d, pior
def entre(d, t):
    """desenho numa espessura qualquer; para lá dos extremos continua-se só um pouco"""
    q = sorted(d); t = min(max(t, .72 * q[0]), 1.06 * q[-1]); i = min(max(np.searchsorted(q, t) - 1, 0), len(q) - 2); a, b = q[i], q[i+1]; return d[a] + (d[b] - d[a]) * (t - a) / (b - a)
def na_largura(L, d, T, k):
    """larguras como as desenha um tipógrafo: o que está na horizontal vem de um peso mais preto (ou mais fino), para as hastes ficarem certas depois de apertar; os traços deitados vêm do próprio peso.
    Os dois desenhos têm os mesmos pontos, por isso as curvas continuam lisas"""
    B = entre(d, T)
    if k == 1: return B, 1
    def x(k):
        Tx = T * k ** (.35 if k < 1 else .3) / k; m = 1.06 * max(d); k2 = max(k, .74 * T / m) if Tx > m else k; return entre(d, Tx)[:, 0] * k2, k2
    X, k2 = x(k); P = np.stack([X, B[:, 1]], 1); X2, _ = x(k ** .55)
    for g in range(L.ng):
        if L.acentos[g] or L.ponto[g]: i = L.pg[g]; q = B[i, 0] if L.ponto[g] else X2[i]; P[i, 0] = q - (q.min() + q.max()) / 2 + (X[i].min() + X[i].max()) / 2
    return P, k2
def uma(n):
    c, e, on = pts(n) if gl[n].numberOfContours else (None, None, None); av = hm[n][0] * E; ch = car.get(n, '')
    if c is None: return n, None, None, [(None, av * (l['wdth'] / 100) ** .8) for l in LOCS], 0
    c = c * E; dec = unicodedata.normalize('NFD', ch) if ch else ''
    L = Letra(c, e, on, H, [0, xh, cap, topo('d') * E], acento=len(dec) > 1, pontos=ch in PONTOS)
    p = c[:, 0]; sl, sr = p.min(), av - p.max(); r = []; maus = 0; mg = L.pg[L.maior]; topo_l = L.p[mg, 1].max()
    if n == '.notdef' or av == 0: return n, L, None, [(L.p, av)] * len(LOCS), 0
    dz, maus = desenhos(L)
    for l in LOCS:
        T = espessura(l['wght']); T = H if abs(l['wght'] - w0) < 1 else T; P, k = na_largura(L, dz, T, l['wdth'] / 100); ky, fy = alturas(ch, l, topo_l)
        if fy is not None:   # a altura muda; os traços deitados vêm de um peso que, depois de esticado, dá a espessura certa
            y0 = entre(dz, T)[:, 1]; y1 = entre(dz, T / ky)[:, 1]; z = xh if ch.islower() else cap; d = np.where((y0 > 0) & (y0 < z), y1 - y0, 0) * ky; P = np.stack([P[:, 0], fy(y0) + d], 1)
            for g in range(L.ng):   # pontos e acentos sobem ou descem inteiros
                if L.acentos[g] or L.ponto[g]: i = L.pg[g]; P[i, 1] = y0[i] + float(fy(np.array([y0[i].min()]))[0]) - y0[i].min()
        dT = T - H; x0, x1 = P[mg, 0].min(), P[mg, 0].max()
        # espaços: a letra preta junta-se um pouco, a fina respira; as saliências (acentos largos, caudas) contam pela letra de base
        a0, a1 = L.p[mg, 0].min(), av - L.p[mg, 0].max()
        if MODO == 'igual': A = av * k; d = (A - (x1 - x0)) * a0 / max(a0 + a1, 1e-6) if a0 + a1 > .02 else (A - (x1 - x0)) / 2
        elif MODO == 'ligada': d = a0 * k; A = d + x1 - x0 + a1 * k
        else: g = -.24 * dT; d, z = [max(q * k ** .8 + g, min(q * k ** .8, .012)) for q in (a0, a1)]; A = d + x1 - x0 + z
        P = P + [d - x0, 0]; r.append((P, A))
    return n, L, None, r, maus
if __name__ == '__main__':
    with Pool(int(os.environ.get('NUCLEOS', 4))) as p: res = {r[0]: r for r in p.imap_unordered(uma, ordem, 4)}
    model = VariationModel([{k: v for k, v in normalizeLocation(l, ax).items() if v} for l in LOCS], axisOrder=list(ax))
    gv = newTable('gvar'); gv.version = 1; gv.reserved = 0; gv.variations = {}; maus = []
    for n in ordem:
        _, L, _, r, m = res[n]; ds = model.getDeltas([np.concatenate([(p if p is not None else np.zeros((0, 2))) * UPM, [[0, 0], [a * UPM, 0], [0, 0], [0, 0]]]) for p, a in r]); d0 = ds[0]; g = Glyph(); g.numberOfContours = 0
        if m > 2.5: maus.append(car.get(n, n))
        if L is not None:
            g.numberOfContours = len(L.ends); g.coordinates = GlyphCoordinates([(round(x), round(y)) for x, y in d0[:-4]]); g.flags = bytearray(L.on); g.endPtsOfContours = L.ends
            g.program = ttProgram.Program(); g.program.fromBytecode(b''); g.recalcBounds(gl)
        gl.glyphs[n] = g; hm[n] = (round(d0[-3][0]), g.xMin if L is not None else 0)
        gv.variations[n] = [TupleVariation(sup, [(round(x), round(y)) for x, y in d]) for sup, d in zip(model.supports[1:], ds[1:]) if np.abs(d).max() >= .5]
    print(dst, 'letras a rever à vista:', ''.join(maus))
    f['gvar'] = gv; fv = newTable('fvar'); fv.instances = []; fv.axes = []
    for t, nome in (('wght', 'Weight'), ('wdth', 'Width'), ('YTLC', 'Lowercase Height'), ('YTUC', 'Uppercase Height')):
        a = Axis(); a.axisTag = t; a.minValue, a.defaultValue, a.maxValue = ax[t]; a.axisNameID = f['name'].addMultilingualName({'en': nome}, f, minNameID=256); fv.axes.append(a)
    f['fvar'] = fv; f['head'].unitsPerEm = UPM; h, os2 = f['hhea'], f['OS/2']; h.ascent, h.descent, h.lineGap = ASC, DESC, 0
    os2.sTypoAscender, os2.sTypoDescender, os2.sTypoLineGap, os2.usWinAscent, os2.usWinDescent = ASC, DESC, 0, ASC, -DESC; os2.sxHeight, os2.sCapHeight = round(xh * UPM), round(cap * UPM)
    for t in ('HVAR', 'MVAR', 'avar', 'STAT', 'fpgm', 'prep', 'cvt ', 'gasp', 'hdmx', 'VDMX', 'LTSH', 'DSIG', 'meta', 'GPOS', 'GSUB', 'GDEF', 'kern'):
        if t in f: del f[t]
    f.flavor = None; f.save(dst)
