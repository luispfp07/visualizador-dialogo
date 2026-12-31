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
import sys, os, math, hashlib, itertools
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

GRANDES = bool(os.environ.get('FACETAS'))   # derivadas: poucas facetas grandes, em vez de uma por cada bocadinho de curva
def facetas(sB, nf, ne):
    """Prepara o anguloso de facetas grandes: entre dois pontos-chave (cantos e extremos da curva) ficam só dois vértices, como num octógono.
    Devolve a função que o calcula na geometria de cada master."""
    planos = []; a0 = 0
    for e in ne:
        on = [i for i in range(a0, e + 1) if nf[i]]; m = len(on); P = [sB[i] for i in range(a0, e + 1)]; L = e - a0 + 1; pt = lambda i: P[(i - a0) % L]
        def ang(i, d):
            for j in range(1, L):
                q = pt(i + d * j); v = ((q[0] - pt(i)[0]) * d, (q[1] - pt(i)[1]) * d)
                if math.hypot(*v) > 1.5: return math.atan2(v[1], v[0])
            return 0
        dif = lambda a, b: (b - a + math.pi) % (2 * math.pi) - math.pi
        T = [(ang(i, -1), ang(i, 1)) for i in on]; chave = [abs(dif(*t)) > math.radians(30) for t in T]
        for k in range(m):   # extremos: a tangente passa pela horizontal ou pela vertical
            t = math.atan2(math.sin(T[k][0]) + math.sin(T[k][1]), math.cos(T[k][0]) + math.cos(T[k][1])); f = lambda x: abs((x + math.pi / 4) % (math.pi / 2) - math.pi / 4)
            v = [math.atan2(math.sin(T[(k+d) % m][0]) + math.sin(T[(k+d) % m][1]), math.cos(T[(k+d) % m][0]) + math.cos(T[(k+d) % m][1])) for d in (-1, 1)]
            if not chave[k] and f(t) < math.radians(9) and f(t) <= f(v[0]) and f(t) < f(v[1]): chave[k] = True
        ks = [k for k in range(m) if chave[k]] or [0, m // 2]
        larg = max(max(p[0] for p in P) - min(p[0] for p in P), max(p[1] for p in P) - min(p[1] for p in P)); forca = .4 if larg < SMALL * upm else 1
        runs = []
        for z, k in enumerate(ks):
            n = (ks[(z + 1) % len(ks)] - k) % m or m; r = [on[(k + j) % m] for j in range(n + 1)]
            if n < 2: continue
            q = [sB[i] for i in r]; ac = [0.]
            for a, b in zip(q, q[1:]): ac.append(ac[-1] + math.hypot(a[0] - b[0], a[1] - b[1]))
            vira = abs(sum(dif(ang(r[j], 1), ang(r[j + 1], -1)) for j in range(n)) + sum(dif(*T[(k + j) % m]) for j in range(1, n)))
            fr = [x / (ac[-1] or 1) for x in ac]; perto = lambda x, lo, hi: min(range(lo, hi), key=lambda j: abs(fr[j] - x))
            v = () if vira < math.radians(14) else (perto(.5, 1, n),) if n < 3 or vira < math.radians(40) else (lambda a: (a, perto(.67, a + 1, n)))(perto(.33, 1, n - 1))
            runs.append([r, fr, v, 1.])
        planos.append((a0, e, runs, forca)); a0 = e + 1
    def calc(P):
        out = [tuple(p) for p in P]
        for a, e, runs, forca in planos:
            L = e - a + 1; viz = lambda i, d: next((P[a + (i - a + d * j) % L] for j in range(1, L) if math.hypot(P[a + (i - a + d * j) % L][0] - P[i][0], P[a + (i - a + d * j) % L][1] - P[i][1]) > 1.5), P[i])
            pesos = {}
            for r, fr, v, peso in runs:
                for i in r[:-1]: pesos[i] = peso * forca
                A, B = P[r[0]], P[r[-1]]; nos = [(0, A)]
                if v:
                    a1, b1 = viz(r[0], 1), viz(r[-1], -1); u = (a1[0] - A[0], a1[1] - A[1]); w = (b1[0] - B[0], b1[1] - B[1]); lu, lw = math.hypot(*u) or 1, math.hypot(*w) or 1; u = (u[0] / lu, u[1] / lu); w = (w[0] / lw, w[1] / lw)
                    det = u[0] * -w[1] + u[1] * w[0]; d = (B[0] - A[0], B[1] - A[1]); cd = math.hypot(*d); ok = abs(det) > .2
                    if ok:
                        s, t = (d[0] * -w[1] + d[1] * w[0]) / det, (u[0] * d[1] - u[1] * d[0]) / det; ok = 0 < s < 1.6 * cd and 0 < t < 1.6 * cd
                    if len(v) == 1: M = P[r[v[0]]]; X = (A[0] + u[0] * s, A[1] + u[1] * s) if ok else M; nos.append((v[0], (M[0] * .6 + X[0] * .4, M[1] * .6 + X[1] * .4)))
                    elif ok: nos += [(v[0], (A[0] + u[0] * s * .52, A[1] + u[1] * s * .52)), (v[1], (B[0] + w[0] * t * .52, B[1] + w[1] * t * .52))]
                    else: nos += [(j, P[r[j]]) for j in v]
                nos.append((len(r) - 1, B))
                for (i, p), (j, q) in zip(nos, nos[1:]):
                    for k in range(i, j + 1):
                        x = (fr[k] - fr[i]) / ((fr[j] - fr[i]) or 1); alvo = (p[0] + (q[0] - p[0]) * x, p[1] + (q[1] - p[1]) * x); o = P[r[k]]; out[r[k]] = alvo
            for i in range(a, e + 1):   # os pontos de curva ficam na reta entre os vizinhos
                if not nf[i]: p, q = out[a + (i - a - 1) % L], out[a + (i - a + 1) % L]; out[i] = ((p[0] + q[0]) / 2, (p[1] + q[1]) / 2)
            for i in range(a, e + 1):   # cada troço só vai até onde a letra aguenta
                ant = next((a + (i - a - k) % L for k in range(0, L) if nf[a + (i - a - k) % L]), i); w = pesos.get(ant, forca); o = P[i]; out[i] = (o[0] + (out[i][0] - o[0]) * w, o[1] + (out[i][1] - o[1]) * w)
        return out
    calc.runs = [r for q in planos for r in q[2]]; return calc
def formas(P, nf, ne):
    """peças e buracos que se veem, para saber se as facetas partiram ou fecharam alguma coisa"""
    from shapely.geometry import Polygon
    from shapely.ops import unary_union
    fora, dentro = [], []; a = 0
    for e in ne:
        idx = list(range(a, e + 1)); a = e + 1; q = []
        for k, i in enumerate(idx):
            j = idx[(k + 1) % len(idx)]; h = idx[k - 1]
            if nf[i]: q.append(P[i]); continue
            A = P[h] if nf[h] else ((P[h][0] + P[i][0]) / 2, (P[h][1] + P[i][1]) / 2); B = P[j] if nf[j] else ((P[j][0] + P[i][0]) / 2, (P[j][1] + P[i][1]) / 2)
            q += [((1-t)**2 * A[0] + 2*t*(1-t) * P[i][0] + t*t * B[0], (1-t)**2 * A[1] + 2*t*(1-t) * P[i][1] + t*t * B[1]) for t in (0, .33, .67, 1)]
        if len(q) < 3: continue
        G = Polygon(q); ar = sum(x[0] * y[1] - y[0] * x[1] for x, y in zip(q, q[1:] + q[:1])); (fora if ar < 0 else dentro).append(G.buffer(0) if G.is_valid else max((G.buffer(0), G.buffer(-1), G.buffer(1)), key=lambda g: g.area))
        if not G.is_valid: nos[0] += abs(G.length)
    g = unary_union(fora); g = g.difference(unary_union(dentro)) if dentro else g; g = g.buffer(-.0015 * upm); g = [q for q in getattr(g, 'geoms', [g]) if q.area > 2e-5 * upm ** 2]
    return len(g), sum(1 for q in g for r in q.interiors if Polygon(r).area > 4e-5 * upm ** 2)
nos = [0.]
def acalmar(fac, Ps, nf, ne):
    """facetas que partem a letra em algum extremo ficam mais discretas (só essas)"""
    ref = [formas(P, nf, ne) for P in Ps]
    def mal():
        r = 0
        for P, o in zip(Ps, ref):
            nos[0] = 0; a = formas(P, nf, ne); n0 = nos[0]; nos[0] = 0; b = formas(fac(P), nf, ne); r += abs(a[0] - b[0]) + abs(a[1] - b[1]) + (.6 if nos[0] and not n0 else 0)
        return r
    m = mal()
    for w in (.55, .25, 0.):
        if m < .5: break
        for r in fac.runs:
            v = r[3]; r[3] = min(v, w); n = mal()
            if n < m - .3: m = n
            else: r[3] = v
            if m < .5: break
    if m >= .5:
        for w in (.5, .2):
            for r in fac.runs: r[3] = min(r[3], w)
            if mal() < m - .5: break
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
        for axes, d in ((SL, skew(sD)),) if GRANDES else ((ANG, sub(apply(TA, D), sD)), (SL, skew(sD))):
            d = R(d)
            if nz(d): new.append(TupleVariation({**tv.axes, **axes}, d + zero))
    sB = apply(S, base)
    dA = sub(apply(TA, base), sB)
    fac = facetas(sB, nf, ne) if GRANDES else None
    if not GRANDES: new.append(TupleVariation(dict(ANG), R(dA) + z4))
    new.append(TupleVariation(dict(SL), R(skew(sB, xh / 2 * TAN)) + z4))
    d = R(skew(dA))
    if nz(d) and not GRANDES: new.append(TupleVariation({**SL, **ANG}, d + z4))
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
    vR, vW, vA = [], [], []; t0 = thick(sB, ne)
    def geometria(L):
        P = [list(p) for p in base]
        for tv in tvs:
            sc = supportScalar(L, tv.axes)
            if sc:
                for i in range(nb): P[i][0] += sc * tv.coordinates[i][0]; P[i][1] += sc * tv.coordinates[i][1]
        return P
    if GRANDES: acalmar(fac, [apply(S, geometria(L)) for L in locs if len(L) < 2 and not set(L) & {'YTLC', 'YTUC'}], nf, ne)
    for L in locs:
        P = geometria(L)
        sP = apply(S, P); tm = thick(sP, ne)
        vR.append(np.array(sub(soft(S, TR, CR, P, tm), sP)))
        if GRANDES: vA.append(np.array(sub(fac(sP), sP)))
        vW.append(np.array(wobble(name, sP, tm / t0)))
    model = VariationModel(locs, axisOrder=order)
    for ax, vals in ((RND, vR), (WOB, vW), *([(ANG, vA)] if GRANDES else [])):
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
