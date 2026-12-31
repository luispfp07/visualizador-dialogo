"""Build do Dito (e Dito Serif) a partir de uma fonte variável TrueType em OFL.
Eixos novos, todos por transformações lineares dos pontos (exatas em todo o espaço de design):
  ANGL 0-100  anguloso facetado (curva -> 2 retas pelo ponto de controlo; K, K_SMALL)
  ROND 0-100  macio: cantos viram curvas (2 pontos novos por canto, colados no estado normal)
  WOBL 0-100  mão: rotação ligeira por letra + ondulação suave dos contornos
  slnt -15-0  inclinação: substitui a da fonte de origem por cisalhamento exato
v2 (1 dez noite): ROND e WOBL deixaram de ser deltas fixos. São calculados na geometria de cada master
(+ cantos combinados wght/wdth/opsz) e reinterpolados: o raio do Macio fica <= 2,5x a espessura do traço
e a ondulação da Mão escala com a espessura -> o fio fino já não se cruza. Origem: Roboto Flex / Roboto Serif
(subconjunto latino do Google Fonts).
uso: python3 build_dito.py origem destino.(ttf|woff2) "Nome" [eixos_a_fixar=XTRA:468,YTAS:750,...]"""
import sys, math, hashlib, itertools
import numpy as np
from fontTools.ttLib import TTFont
from fontTools.ttLib.tables._g_v_a_r import TupleVariation
from fontTools.ttLib.tables._f_v_a_r import Axis
from fontTools.ttLib.tables import otTables as ot, ttProgram
from fontTools.ttLib.tables._g_l_y_f import GlyphCoordinates
from fontTools.varLib import instancer
from fontTools.otlLib.builder import buildStatTable
from fontTools.varLib.models import VariationModel, supportScalar

src, dst, family = sys.argv[1], sys.argv[2], sys.argv[3]
pin_arg = sys.argv[4] if len(sys.argv) > 4 else 'XTRA:468,YTAS:750,YTDE:-203,YTFI:738'
K, K_SMALL, SMALL = 0.8, 0.35, 0.22          # anguloso
R_EM, R_MAXF, CORNER_DEG, R_THICK = 0.16, 0.48, 28, 2.5   # macio: raio (fração do em), fração máx. da aresta, ângulo mínimo de canto
ROT_DEG, WAVE_EM = 4.0, 0.018                # mão: rotação máx. por letra, amplitude da ondulação
SLANT = 15.0
PRUNE = 2
MAIN = ('wght', 'wdth', 'opsz')  # eixos cujos cantos combinados também são amostrados

f = TTFont(src)
tags = [a.axisTag for a in f['fvar'].axes]
pin = {}
for kv in pin_arg.split(','):
    if not kv: continue
    k, v = kv.split(':')
    if k in tags: pin[k] = float(v)
if 'slnt' in tags: pin['slnt'] = 0
f = instancer.instantiateVariableFont(f, pin)
glyf, gvar = f['glyf'], f['gvar']
upm = f['head'].unitsPerEm
xh = f['OS/2'].sxHeight or int(0.53 * upm)
TAN = math.tan(math.radians(SLANT))

def lin(*terms):
    out = {}
    for w, c in terms:
        for i, x in c.items():
            out[i] = out.get(i, 0) + w * x
    return out

def apply(M, pts):
    return [(sum(w * pts[i][0] for i, w in c.items()), sum(w * pts[i][1] for i, w in c.items())) for c in M]

def structure(g, coords):
    """Nova estrutura de pontos (mesma forma) + alvos lineares de ANGL e ROND."""
    flags, ends = list(g.flags), list(g.endPtsOfContours)
    S, TA, TR, CR, nf, ne = [], [], [], [], [], []
    start = 0
    for e in ends:
        idx = list(range(start, e + 1)); n = len(idx)
        xs = [coords[i][0] for i in idx]; ys = [coords[i][1] for i in idx]
        k_c = K_SMALL if max(max(xs) - min(xs), max(ys) - min(ys)) < SMALL * upm else K
        E = []
        for k, i in enumerate(idx):
            E.append(({i: 1.0}, flags[i] & 1))
            j = idx[(k + 1) % n]
            if not (flags[i] & 1) and not (flags[j] & 1):
                E.append(({i: .5, j: .5}, 1))
        # 1) facetado: cada off-curve -> c1, M, c2
        C = []   # (combo, on, alvo_ANGL, papel)
        m = len(E)
        for k, (c, on) in enumerate(E):
            if on:
                C.append((c, 1, c, 'on')); continue
            A, B = E[k - 1][0], E[(k + 1) % m][0]
            corner = lin((1 - k_c, lin((.25, A), (.5, c), (.25, B))), (k_c, c))
            C.append((lin((.5, A), (.5, c)), 0, lin((.5, A), (.5, corner)), 'c1'))
            C.append((lin((.25, A), (.5, c), (.25, B)), 1, corner, 'M'))
            C.append((lin((.5, c), (.5, B)), 0, lin((.5, corner), (.5, B)), 'c2'))
        # 2) macio: cantos (on-curve com mudança de direção) ganham p1, c, p2
        pos = apply([x[0] for x in C], coords)
        q = len(C)
        area = sum(pos[i][0]*pos[(i+1)%q][1]-pos[(i+1)%q][0]*pos[i][1] for i in range(q))
        out_start = len(S)
        for k, (c, on, ta, role) in enumerate(C):
            corner = False
            if on and role == 'on' and C[k - 1][1] and C[(k + 1) % q][1]:  # só cantos entre retas
                P, Pp, Pn = pos[k], pos[k - 1], pos[(k + 1) % q]
                v1 = (P[0] - Pp[0], P[1] - Pp[1]); v2 = (Pn[0] - P[0], Pn[1] - P[1])
                l1, l2 = math.hypot(*v1), math.hypot(*v2)
                if l1 > 1 and l2 > 1:
                    ang = math.degrees(math.acos(max(-1, min(1, (v1[0]*v2[0] + v1[1]*v2[1]) / (l1 * l2)))))
                    cross = v1[0]*v2[1] - v1[1]*v2[0]
                    corner = ang > CORNER_DEG and cross * area > 0  # só cantos convexos
            if not corner:
                S.append(c); TA.append(ta); TR.append(c); nf.append(on); continue
            prev, nxt = C[k - 1][0], C[(k + 1) % q][0]
            S += [c, c, c]; TA += [ta, ta, ta]; nf += [1, 0, 1]
            TR += [None, c, None]; CR.append((len(S) - 3, c, prev, nxt))
        ne.append(len(S) - 1); start = e + 1
    return S, TA, TR, CR, nf, ne

def soft(S, TR, CR, pts, T=1e9):
    """Alvo macio calculado na geometria de CADA master: o raio adapta-se à espessura local
    (antes era fixado na geometria por omissão e as hastes finas cruzavam-se)."""
    out = apply([c if c is not None else {} for c in TR], pts)
    for k, c, prev, nxt in CR:
        P, Pp, Pn = apply([c, prev, nxt], pts)
        l1, l2 = math.hypot(P[0] - Pp[0], P[1] - Pp[1]), math.hypot(P[0] - Pn[0], P[1] - Pn[1])
        r = min(R_EM * upm, R_MAXF * min(l1, l2), R_THICK * T)  # raio <= 2,5x a espessura: o arco não atravessa o traço
        fp, fn = (r / l1 if l1 > 1e-6 else 0), (r / l2 if l2 > 1e-6 else 0)
        out[k] = (P[0] + fp * (Pp[0] - P[0]), P[1] + fp * (Pp[1] - P[1]))
        out[k + 2] = (P[0] + fn * (Pn[0] - P[0]), P[1] + fn * (Pn[1] - P[1]))
    return out

def thick(pts, ends):
    """Espessura média do traço (2·área/perímetro) — a ondulação escala com ela."""
    A = Pm = 0; s0 = 0
    for e in ends:
        c = pts[s0:e + 1]; n = len(c); s0 = e + 1
        A += sum(c[i][0] * c[(i + 1) % n][1] - c[(i + 1) % n][0] * c[i][1] for i in range(n)) / 2  # com sinal: os buracos descontam
        Pm += sum(math.hypot(c[i][0] - c[(i + 1) % n][0], c[i][1] - c[(i + 1) % n][1]) for i in range(n))
    return 2 * abs(A) / Pm if Pm else 1

def wobble(name, pts, amp=1.0):
    """Mão: rotação ligeira da letra + ondulação suave (amp = espessura do master / espessura por omissão,
    para a ondulação não cruzar as hastes finas)."""
    h = int(hashlib.md5(name.encode()).hexdigest(), 16)
    ang = math.radians(((h % 1000) / 999 * 2 - 1) * ROT_DEG)
    ph1, ph2 = (h >> 10) % 628 / 100, (h >> 20) % 628 / 100
    cx = sum(p[0] for p in pts) / len(pts); cy = xh / 2
    A = WAVE_EM * upm * min(1.0, amp); kf = 2 * math.pi / (0.55 * upm)
    out = []
    for x, y in pts:
        rx = cx + (x - cx) * math.cos(ang) - (y - cy) * math.sin(ang)
        ry = cy + (x - cx) * math.sin(ang) + (y - cy) * math.cos(ang)
        dx = A * math.sin(y * kf + ph1) ; dy = A * math.sin(x * kf * 1.3 + ph2)
        out.append((rx - x + dx, ry - y + dy))
    return out

R = lambda v: [(round(x), round(y)) for x, y in v]
sub = lambda a, b: [(p[0] - q[0], p[1] - q[1]) for p, q in zip(a, b)]
skew = lambda v, c=0: [(y * TAN - c, 0) for x, y in v]   # parte que o cisalhamento acrescenta
nz = lambda v: any(x or y for x, y in v)
SL = {'slnt': (-1.0, -1.0, 0.0)}; ANG = {'ANGL': (0.0, 1.0, 1.0)}; RND = {'ROND': (0.0, 1.0, 1.0)}; WOB = {'WOBL': (0.0, 1.0, 1.0)}

hm = f['hmtx'].metrics
for name in f.getGlyphOrder():
    g = glyf[name]
    if g.isComposite() or g.numberOfContours <= 0:
        continue
    base = list(g.coordinates)
    S, TA, TR, CR, nf, ne = structure(g, base)
    new = []; tvs = []
    for tv in gvar.variations.get(name, []):
        if any(x is None for x in tv.coordinates):
            co, ctrl = glyf._getCoordinatesAndControls(name, hm, None)
            tv.calcInferredDeltas(co, ctrl[1])
        tvs.append(tv)
    nb = len(base); z4 = [(0, 0)] * 4
    for tv in tvs:  # forma original e anguloso: lineares, copiados região a região
        D, ph = list(tv.coordinates[:nb]), list(tv.coordinates[nb:])
        sD = apply(S, D); zero = [(0, 0)] * len(ph)
        new.append(TupleVariation(dict(tv.axes), R(sD) + ph))
        for axes, d in ((ANG, sub(apply(TA, D), sD)), (SL, skew(sD))):
            d = R(d)
            if nz(d): new.append(TupleVariation({**tv.axes, **axes}, d + zero))
    sB = apply(S, base)
    dA = sub(apply(TA, base), sB)
    new.append(TupleVariation(dict(ANG), R(dA) + z4))
    new.append(TupleVariation(dict(SL), R(skew(sB, xh / 2 * TAN)) + z4))
    d = R(skew(dA))
    if nz(d): new.append(TupleVariation({**SL, **ANG}, d + z4))
    # macio e mão: não-lineares -> calculados na geometria de cada master (pico de cada região)
    locs = [{}]
    for tv in tvs:
        L = {a: p for a, (lo, p, hi) in tv.axes.items() if p}
        if L and L not in locs: locs.append(L)
    # cantos combinados dos eixos principais (ex. fino+largo): sem eles a interpolação somava
    # o raio grande do largo ao traço fino do leve e o arco atravessava o traço
    pk = {a: sorted({L[a] for L in locs if len(L) == 1 and a in L}) for a in MAIN}
    for combo in itertools.product(*[[0.0] + pk[a] for a in MAIN]):
        L = {a: v for a, v in zip(MAIN, combo) if v}
        if len(L) > 1 and L not in locs: locs.append(L)
    order = sorted({a for L in locs for a in L})
    vR, vW = [], []; t0 = thick(sB, ne)
    for L in locs:
        P = [list(p) for p in base]
        for tv in tvs:
            sc = supportScalar(L, tv.axes)
            if sc:
                for i in range(nb):
                    P[i][0] += sc * tv.coordinates[i][0]; P[i][1] += sc * tv.coordinates[i][1]
        sP = apply(S, P); tm = thick(sP, ne)
        vR.append(np.array(sub(soft(S, TR, CR, P, tm), sP)))
        vW.append(np.array(wobble(name, sP, tm / t0)))
    model = VariationModel(locs, axisOrder=order)
    for ax, vals in ((RND, vR), (WOB, vW)):
        for sup, d in zip(model.supports, model.getDeltas(vals)):
            d = R([tuple(x) for x in d]); reg = {**sup, **ax}
            if max(max(abs(x), abs(y)) for x, y in d) <= PRUNE: continue  # deltas de 1-2 unidades não se veem: ficheiro mais leve
            new.append(TupleVariation(reg, d + z4))
            ds = R(skew(d))  # inclinar também o macio e a mão (em todas as regiões: sem isto o fio fino desalinha a 15°)
            if nz(ds): new.append(TupleVariation({**reg, **SL}, ds + z4))
    g.coordinates = GlyphCoordinates(R(sB)); g.flags = bytearray(nf); g.endPtsOfContours = ne
    g.program = ttProgram.Program(); g.program.fromBytecode(b'')
    gvar.variations[name] = new

nm = f['name']
for tag, lo, de, hi, label in (('ANGL', 0, 0, 100, 'Angular'), ('ROND', 0, 0, 100, 'Soft'), ('WOBL', 0, 0, 100, 'Hand'), ('slnt', -SLANT, 0, 0, 'Slant')):
    a = Axis(); a.axisTag = tag; a.minValue, a.defaultValue, a.maxValue = lo, de, hi
    a.axisNameID = nm.addMultilingualName({'en': label}, f, minNameID=256)
    f['fvar'].axes.append(a)
    for inst in f['fvar'].instances: inst.coordinates[tag] = de
    if 'avar' in f: f['avar'].segments[tag] = {-1.0: -1.0, 0.0: 0.0, 1.0: 1.0}
    for t in ('HVAR', 'MVAR'):
        if t in f:
            rl = f[t].table.VarStore.VarRegionList; rl.RegionAxisCount += 1
            for r in rl.Region:
                x = ot.VarRegionAxis(); x.StartCoord = x.PeakCoord = x.EndCoord = 0.0; r.VarRegionAxis.append(x)
    if 'GDEF' in f and getattr(f['GDEF'].table, 'VarStore', None):
        rl = f['GDEF'].table.VarStore.VarRegionList; rl.RegionAxisCount += 1
        for r in rl.Region:
            x = ot.VarRegionAxis(); x.StartCoord = x.PeakCoord = x.EndCoord = 0.0; r.VarRegionAxis.append(x)
for t in ('fpgm', 'prep', 'cvt ', 'gasp', 'STAT'):
    if t in f: del f[t]
ps = family.replace(' ', '')
for rec in list(nm.names):
    if rec.nameID in (1, 16): rec.string = family
    elif rec.nameID == 4: rec.string = family + ' Regular'
    elif rec.nameID == 6: rec.string = ps + '-Regular'
    elif rec.nameID == 3: rec.string = '0.3;' + ps + '-Regular'
    elif rec.nameID == 25: rec.string = ps
buildStatTable(f, [dict(tag=a.axisTag, name=nm.getDebugName(a.axisNameID) or a.axisTag) for a in f['fvar'].axes])
f['maxp'].recalc(f)
f.flavor = 'woff2' if dst.endswith('woff2') else None
f.save(dst)
print('ok', dst, [a.axisTag for a in f['fvar'].axes])
