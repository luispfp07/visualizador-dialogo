"""Dá pesos a uma fonte que só tem um: desloca cada lado do contorno para fora (mais preta) ou para dentro (mais fina).
O número de pontos não muda, por isso os desenhos novos podem interpolar entre si: é o que faz uma fonte variável.
Os traços finos mexem menos do que os grossos (mantém-se o contraste), os olhos das letras não se fecham e a altura não muda."""
import numpy as np
RIGIDO = .3   # tamanho (em hastes) abaixo do qual um pormenor mexe como uma peça só
FOLGA = 1.2   # testa-se com um pouco mais do que se afina, para sobrar sempre traço
def flat(pts, on, n=6):
    """contorno quadrático TrueType -> polígono"""
    P = []; m = len(pts)
    for i in range(m):
        j = (i + 1) % m; P.append((pts[i], on[i]))
        if not on[i] and not on[j]: P.append((((pts[i][0]+pts[j][0])/2, (pts[i][1]+pts[j][1])/2), 1))
    k = next((i for i, p in enumerate(P) if p[1]), 0); P = P[k:] + P[:k]; out = []; i = 0
    while i < len(P):
        a = P[i][0]; out.append(a)
        if i + 1 < len(P) and not P[i+1][1]:
            c = P[i+1][0]; b = P[(i+2) % len(P)][0]
            out += [((1-t)**2*a[0]+2*t*(1-t)*c[0]+t*t*b[0], (1-t)**2*a[1]+2*t*(1-t)*c[1]+t*t*b[1]) for t in np.linspace(0, 1, n+1)[1:-1]]; i += 2
        else: i += 1
    return out
class Letra:
    def __init__(s, pts, ends, flags, haste, upm, niveis):
        s.p = np.array(pts, float); s.h = haste; s.upm = upm; s.cs = []; a = 0; segs = []
        for e in ends: s.cs.append(np.arange(a, e+1)); a = e + 1
        area = 0
        for c in s.cs:
            f = np.array(flat([tuple(q) for q in s.p[c]], [flags[i] & 1 for i in c])); g = np.roll(f, -1, 0); segs.append(np.hstack([f, g])); area += (f[:,0]*g[:,1]-g[:,0]*f[:,1]).sum()/2
        S = np.vstack(segs); sinal = 1 if area < 0 else -1  # fora fica à esquerda do percurso
        A, B = S[:, :2], S[:, 2:]; s.ar = []
        for c in s.cs:
            n = len(c); ed = []
            for i in range(n):
                p, q = s.p[c[i]], s.p[c[(i+1) % n]]; v = q - p; L = np.hypot(*v)
                if L < 1e-6: ed.append(None); continue
                N = np.array([-v[1], v[0]]) / L * sinal; m = (p + q) / 2; D = -N       # raio para dentro
                E = B - A; den = D[0]*E[:,1] - D[1]*E[:,0]; w = A - m
                with np.errstate(divide='ignore', invalid='ignore'):
                    t = (w[:,0]*E[:,1] - w[:,1]*E[:,0]) / den; u = (w[:,0]*D[1] - w[:,1]*D[0]) / den
                cz = np.sort(t[(np.abs(den) > 1e-9) & (u >= 0) & (u < 1)])
                if len(cz) == 0: ed.append((N, haste, 1e9, L)); continue
                k = int(np.argmin(np.abs(cz))); dentro = cz[k+1:] - cz[k]; dentro = dentro[dentro > 1]; fora = cz[k] - cz[:k]; fora = fora[fora > 1]
                ed.append((N, dentro[0] if len(dentro) else haste, fora[-1] if len(fora) else 1e9, L))
            for i in range(n):
                if ed[i] is None: j = next(x for x in range(1, n+1) if ed[(i+x) % n] is not None); ed[i] = ed[(i+j) % n]
            s.ar.append(ed)
        s.ini = np.cumsum([0] + [len(c) for c in s.cs])[:-1]
        s.preparar_cruzes([[flags[i] & 1 for i in c] for c in s.cs])
        y = s.p[:, 1]; s.niv = [(y.min(), -1), (y.max(), 1)] if len(y) else []
        for v, d in niveis:
            if len(y) and y.min() < v - .05*upm*(d > 0) and y.max() > v + .05*upm*(d < 0) and all(abs(v - q) > .06*upm for q, _ in s.niv): s.niv.append((v, d))
    def preparar_cruzes(s, ons, passos=4):
        """contorno em segmentos de reta, como combinação dos pontos (M @ pontos), e os cruzamentos que o original já tem"""
        L, seg, N = [], [], len(s.p)
        for c, on in zip(s.cs, ons):
            m = len(c); a0 = len(L)
            def linha(*q):
                r = np.zeros(N)
                for i, w in q: r[c[i % m]] += w
                L.append(r)
            meio = lambda i, j, w: [(i, w)] if on[i % m] else [(i, w/2), (j, w/2)]
            for i in range(m):
                if on[i]: linha((i, 1)); continue
                ini = 0 if on[i-1] else 1   # a seguir a outro ponto de curva começa no meio dos dois
                for t in np.linspace(0, 1, passos + 1)[(0 if ini else 1):-1]: linha(*meio(i-1, i, (1-t)**2), (i, 2*t*(1-t)), *meio(i+1, i, t*t))
            b = len(L); seg += [(k, a0 + (k + 1 - a0) % (b - a0)) for k in range(a0, b)]
        s.M = np.array(L); s.sg = np.array(seg); I, J = np.triu_indices(len(seg), 1); u, v = s.sg[I], s.sg[J]
        ok = (u[:,0] != v[:,1]) & (u[:,1] != v[:,0]); s.par = I[ok], J[ok]; s.jata = s.cruzes(s.p)
        s.par = tuple(q[~s.jata] for q in s.par); s.pts_seg = (np.abs(s.M[s.sg[:,0]]) + np.abs(s.M[s.sg[:,1]])) > 0
    def cruzes(s, P):
        F = s.M @ P; I, J = s.par; a, b, c, d = F[s.sg[I,0]], F[s.sg[I,1]], F[s.sg[J,0]], F[s.sg[J,1]]
        o = lambda p, q, r: (q[:,0]-p[:,0])*(r[:,1]-p[:,1]) - (q[:,1]-p[:,1])*(r[:,0]-p[:,0])
        return (o(a,b,c) * o(a,b,d) < 0) & (o(c,d,a) * o(c,d,b) < 0)
    def resolver(s, D):
        """Pontos novos para as distâncias D (uma por lado): os lados compridos mexem exatamente o que se pede;
        os pormenores pequenos (pontas, serifas, cantos) seguem quase rígidos, em vez de se dobrarem.
        Onde os dois lados do traço se cruzariam, cede o lado mais curto."""
        n = len(s.p); lados = [(c[i], c[(i+1) % len(c)], ed[i][0], ed[i][3], k) for c, ed, d0 in zip(s.cs, s.ar, s.ini) for i, k in zip(range(len(c)), range(d0, d0 + len(c)))]
        I = np.array([x[0] for x in lados]); J = np.array([x[1] for x in lados]); N = np.array([x[2] for x in lados]); L = np.hypot(*(s.p[J] - s.p[I]).T); m = len(I); r = np.arange(m)
        L1 = np.maximum(L, .002 * s.upm); w = np.sqrt(L1); q = RIGIDO * s.h / w; A = np.zeros((4*m, 2*n))
        for x in (0, 1):
            np.add.at(A, (r, 2*I + x), N[:, x] * w); np.add.at(A, (m + r, 2*J + x), N[:, x] * w)
            np.add.at(A, (2*m + x*m + r, 2*J + x), q); np.add.at(A, (2*m + x*m + r, 2*I + x), -q)
        G = np.linalg.solve(A.T @ A + 1e-6 * np.eye(2*n), A.T[:, :2*m]); D = D.copy()
        seg_l = s.pts_seg[:, I] & s.pts_seg[:, J]
        for _ in range(16):
            V = (G @ np.concatenate([w * D, w * D])).reshape(-1, 2); z = s.cruzes(s.p + V * FOLGA)
            if not z.any(): break
            mau = np.zeros(m, bool)
            for i, j in zip(s.par[0][z], s.par[1][z]):
                u, v = seg_l[i], seg_l[j]; a, b = L[u].max(initial=0), L[v].max(initial=0)
                if a < 1.6 * b: mau |= u
                if b < 1.6 * a: mau |= v
            D[mau] *= .7
        return s.p + V
    def peso(s, alvo):
        """alvo: espessura da haste -> pontos novos e quanto cada lado mexeu (para os espaços)"""
        h = s.h; k = (alvo - h) / 2; P = s.p.copy(); todos = []
        for c, ed in zip(s.cs, s.ar):
            n = len(c); d = np.empty(n)
            for i, (N, t, g, L) in enumerate(ed):
                x = min(1.25, t / h)
                d[i] = max(k * min(x, 1), -t * .5 * (1 - (alvo / h) ** min(1, x))) if k < 0 else min(k * (.3 + .7 * min(1, x)), .36 * g)
            for _ in range(2):   # lados quase paralelos mexem o mesmo: a curva fica lisa
                e = d.copy()
                for i in range(n):
                    w, z = 2., 2 * d[i]
                    for j in (i-1, (i+1) % n):
                        q = max(0, float(ed[i][0] @ ed[j][0]) - .6) / .4; w += q; z += q * d[j]
                    e[i] = z / w
                d = e
            d = np.minimum(d, [.3 * q[2] for q in ed]); d = np.maximum(d, [-.4 * q[1] for q in ed])   # depois de alisar, o olho e a haste continuam a caber
            if k < 0: todos.append(d); continue
            for i in range(n):
                n1, n2, d1, d2 = ed[i-1][0], ed[i][0], d[i-1], d[i]; det = n1[0]*n2[1] - n1[1]*n2[0]
                if abs(det) < .12: v = n1 + n2; l = np.hypot(*v); v = v / l * (d1 + d2) / 2 if l > .2 else n1 * 0
                else:
                    v = np.array([(d1*n2[1] - d2*n1[1]) / det, (n1[0]*d2 - n2[0]*d1) / det]); l = np.hypot(*v); mx = (3.2 if k < 0 else 2) * max(abs(d1), abs(d2), 1e-9)
                    if l > mx: v *= mx / l
                P[c[i]] = s.p[c[i]] + v
        if k < 0: P = s.resolver(np.concatenate(todos))
        nos = []
        for v, sg in s.niv:   # os topos e as bases voltam às alturas de origem
            q = np.abs(s.p[:, 1] - v) < .02 * s.upm
            if q.any(): nos.append(((P[q, 1] * sg).max() * sg, (s.p[q, 1] * sg).max() * sg))
        nos.sort()
        if len(nos) > 1 and all(b[0] > a[0] + 1 and b[1] > a[1] for a, b in zip(nos, nos[1:])): P[:, 1] = np.interp(P[:, 1], [a for a, _ in nos], [b for _, b in nos])
        return P, k * (.95 if k > 0 else .7)
ESCALA = [(100, .012), (200, .035), (400, .095), (700, .165), (900, .22), (1000, .25)]
espessura = lambda w: float(np.interp(w, *zip(*ESCALA)))
peso_de = lambda t: float(np.interp(t, [b for _, b in ESCALA], [a for a, _ in ESCALA]))
