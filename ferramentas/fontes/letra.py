"""Redesenha uma letra noutro peso, largura ou altura sem mudar o número de pontos (é isso que permite interpolar).
Não se deforma o desenho: primeiro esticam-se as proporções, depois cada traço volta à espessura pedida, medida no próprio contorno.
  - as linhas direitas continuam direitas e as curvas lisas: a direção de cada lado custa caro a mudar
  - as alturas (linha de base, x, maiúsculas) não saem do sítio; o que o traço engorda sai do branco de dentro
  - o branco de dentro nunca desce de um mínimo: quando já não cabe, a letra alarga, e só depois o traço cede
  - pontos (i ! ? … :) crescem inteiros, redondos; acentos engordam menos e nunca encostam à letra
Tudo em unidades de altura de letra (em)."""
import numpy as np

class Grupo:
    """um contorno de fora com os seus buracos"""
    def __init__(s, cs): s.cs = cs

def area(P): x, y = P[:, 0], P[:, 1]; return float((x * np.roll(y, -1) - np.roll(x, -1) * y).sum() / 2)
def dentro(p, P):
    q = np.roll(P, -1, 0); c = (P[:, 1] > p[1]) != (q[:, 1] > p[1])
    with np.errstate(divide='ignore', invalid='ignore'): x = P[:, 0] + (p[1] - P[:, 1]) / (q[:, 1] - P[:, 1]) * (q[:, 0] - P[:, 0])
    return bool((c & (x > p[0])).sum() % 2)

def linhas(on, idx, N):
    """contorno TrueType -> segmentos [(tipo, linhas da matriz que dão os pontos a, c, b)]"""
    m = len(idx); E = []
    def lin(*q):
        r = np.zeros(N)
        for i, w in q: r[idx[i % m]] += w
        return r
    for i in range(m):
        E.append((lin((i, 1)), on[i]))
        if not on[i] and not on[(i + 1) % m]: E.append((lin((i, .5), (i + 1, .5)), 1))
    k = next(i for i, e in enumerate(E) if e[1]); E = E[k:] + E[:k]; r = []; i = 0
    while i < len(E):
        a = E[i][0]
        if E[(i + 1) % len(E)][1]: r.append(('L', a, None, E[(i + 1) % len(E)][0])); i += 1
        else: r.append(('Q', a, E[i + 1][0], E[(i + 2) % len(E)][0])); i += 2
    return r

class Letra:
    def __init__(s, pts, ends, on, haste, zonas=(), acento=False, pontos=False):
        s.cx0 = dict(zonas=zonas, acento=acento, pontos=pontos); s.h = haste; P = np.array(pts, float); on = list(on); a = 0; cs = []
        for e in ends: cs.append(list(range(a, e + 1))); a = e + 1
        # sentido: fora com o de TrueType (área negativa), buracos ao contrário. Uma peça solta que venha trocada (cedilha da gótica) é corrigida
        poli = [s.plano(P, on, c) for c in cs]; prof = []
        for i, c in enumerate(cs):
            pai = [j for j in range(len(cs)) if j != i and abs(area(poli[j])) > abs(area(poli[i])) and np.mean([dentro(q, poli[j]) for q in poli[i]]) > .92]; prof.append(pai)
        s.trocados = 0
        for i, c in enumerate(cs):
            fora = len(prof[i]) % 2 == 0
            if (area(poli[i]) < 0) != fora:
                v = [c[0]] + c[:0:-1]; P[c] = P[v]; on_ = [on[k] for k in v]
                for k, o in zip(c, on_): on[k] = o
                s.trocados += 1
        s.p, s.on, s.ends = P, on, list(ends); N = len(P)
        donos = {i: (i if len(prof[i]) % 2 == 0 else max((j for j in prof[i] if len(prof[j]) % 2 == 0), key=lambda j: -abs(area(poli[j])), default=i)) for i in range(len(cs))}
        s.grupos = {}
        for i, d in donos.items(): s.grupos.setdefault(d, []).append(i)
        # matriz de amostras do contorno, e o contorno partido em retas para medir
        M, T, L, G, F, FE, R = [], [], [], [], [], [], []; s.lados = []; nr = 0; troco = {}; topo_ = set()
        for gi, (d, lst) in enumerate(s.grupos.items()):
            for ci in lst:
                c = cs[ci]; f0 = len(F)
                for t, a, q, b in linhas([on[k] for k in c], c, N):
                    if t == 'L':
                        l = np.hypot(*((b - a) @ P)); us = (.12, .3, .5, .7, .88) if l > .35 * haste else (.5,); nr += 1
                        for u in us: M.append(a * (1-u) + b * u); T.append(b - a); L.append(l / len(us)); G.append(gi); R.append(nr)
                        F.append(a)
                    else:
                        l = np.hypot(*((q - a) @ P)) + np.hypot(*((b - q) @ P)); us = (.2, .5, .8) if l > .35 * haste else (.5,)
                        for u in us: M.append((1-u)**2 * a + 2*u*(1-u) * q + u*u * b); T.append((1-u) * (q - a) + u * (b - q)); L.append(l * .9 / len(us)); G.append(gi); nr += 1; R.append(nr)
                        for u in (0, .25, .5, .75): F.append((1-u)**2 * a + 2*u*(1-u) * q + u*u * b)
                n = len(F) - f0; FE += [(f0 + k, f0 + (k + 1) % n, gi) for k in range(n)]
                m = len(c); v = [P[c[(k + 1) % m]] - P[c[k]] for k in range(m)]
                gira = [abs(np.degrees(np.arctan2(v[k-1][0]*v[k][1] - v[k-1][1]*v[k][0], v[k-1] @ v[k]))) for k in range(m)]   # quanto vira em cada ponto
                curva = [not on[c[k]] or 1 < gira[k] < 32 for k in range(m)]
                s.lados += [(c[k], c[(k + 1) % m], gi, curva[k] or curva[(k + 1) % m]) for k in range(m)]
                sg = [np.degrees(np.arctan2(v[k-1][0]*v[k][1] - v[k-1][1]*v[k][0], v[k-1] @ v[k])) for k in range(m)]
                topo_ |= {(c[k], c[(k + 1) % m]) for k in range(m) if on[c[k]] and on[c[(k + 1) % m]] and sg[k] < -58 and sg[(k + 1) % m] < -58}
                q = [k for k in range(m) if on[c[k]] and gira[k] >= 32]   # troços entre cantos: os curtos são pontas de traço
                for z, k in enumerate(q):
                    f = q[(z + 1) % len(q)]; r = [(k + j) % m for j in range((f - k) % m or m)]; tr = sum(np.hypot(*v[j]) for j in r)
                    for j in r: troco[(c[j], c[(j + 1) % m])] = tr
        s.M, s.T, s.L, s.G, s.F = np.array(M), np.array(T), np.array(L), np.array(G), np.array(F); s.FE = np.array(FE); s.R = np.array(R); s.retas = [np.where(s.R == k)[0] for k in np.unique(s.R) if (s.R == k).sum() > 1]; s.ng = len(s.grupos)
        ps = [np.where(r > 1e-9)[0] for r in s.M]; comp = np.array([min((l for (a, b), l in troco.items() if a in q and b in q), default=9.) for q in ps]); s.ponta = comp < 1.6 * haste
        s.topos = np.array([len(q) == 2 and ((q[0], q[1]) in topo_ or (q[1], q[0]) in topo_) for q in ps])
        s.pontas_l = np.array([(i, j) in topo_ for i, j, _, _ in s.lados])
        s.reta = np.isin(s.R, [k for k in np.unique(s.R) if s.L[s.R == k].sum() > .8 * haste])
        s.lado = np.array([s.L[s.R == k].sum() for k in s.R]) / .98; s._l = s.lado
        cx = [np.concatenate([P[cs[i]] for i in lst]) for lst in s.grupos.values()]; s.cx = [(q.min(0), q.max(0)) for q in cx]
        s.pg = [np.concatenate([cs[i] for i in lst]) for lst in s.grupos.values()]
        ar = [abs(sum(area(poli[i]) for i in lst)) for lst in s.grupos.values()]; s.maior = int(np.argmax(ar))
        s.t = s.igual(s.medir(P)); s.lado = s.topos & (s._l < .85 * s.t);   # a ponta direita de uma barra curta (hífen, +) não é um traço
        s.acentos = [acento and g != s.maior for g in range(s.ng)]
        s.ponto = []
        for g, lst in enumerate(s.grupos.values()):
            w, h = s.cx[g][1] - s.cx[g][0]
            s.ponto.append(pontos and len(lst) == 1 and max(w, h) < 2.1 * haste and .55 < w / max(h, 1e-9) < 1.8 and ar[g] > .6 * w * h)
        # alturas: só os extremos verdadeiros da letra (o alto da curva, o pé da haste), cada um com a sua zona
        s.preso = np.zeros(N, bool); s.zonas = []; n = s.normais(P); ym = (s.M @ P)[:, 1]; deitada = np.abs(n[:, 1]) > .93
        for g in range(s.ng):
            if s.acentos[g] or s.ponto[g]: continue
            if np.ptp(P[s.pg[g], 1]) < 1.9 * haste: continue   # hífen, til, aspas: engordam a partir do meio
            i = s.pg[g]; ks = np.where(deitada & (s.G == g))[0]; y = P[i, 1]
            for z, lado in [(y.min(), -1), (y.max(), 1), *[(z, -1 if z < .05 else 1) for z in zonas]]:
                k = ks[(np.abs(ym[ks] - z) < .02) & (np.sign(n[ks, 1]) == lado)]
                if not len(k) or any(abs(z - q[0]) < .03 and lado == q[1] and g == q[3] for q in s.zonas): continue
                s.zonas.append((float(np.median(ym[k])), lado, k, g))
                s.preso[i[(np.abs(y - z) < .02) & np.isin(i, np.where(s.M[k].max(0) > .3)[0])]] = True
    @staticmethod
    def plano(P, on, c):
        r = []
        for t, a, q, b in linhas([on[k] for k in c], list(range(len(c))), len(c)):
            Q = P[c]; r.append(a @ Q)
            if t == 'Q': r += [((1-u)**2 * a + 2*u*(1-u) * q + u*u * b) @ Q for u in (.33, .67)]
        return np.array(r)
    def normais(s, P):
        t = s.T @ P; l = np.hypot(t[:, 0], t[:, 1]) + 1e-12; return np.stack([-t[:, 1], t[:, 0]], 1) / l[:, None]   # para fora
    def cruzar(s, P):
        """para cada amostra: distâncias, ao longo da normal, a todos os cruzamentos com o contorno do mesmo grupo (positivo = para dentro)"""
        A = s.F @ P; a, b = A[s.FE[:, 0]], A[s.FE[:, 1]]; m = s.M @ P; n = s.normais(P); D = -n; E = b - a
        w = a[None] - m[:, None]; den = D[:, None, 0] * E[None, :, 1] - D[:, None, 1] * E[None, :, 0]
        with np.errstate(divide='ignore', invalid='ignore'):
            t = (w[..., 0] * E[None, :, 1] - w[..., 1] * E[None, :, 0]) / den; u = (w[..., 0] * D[:, None, 1] - w[..., 1] * D[:, None, 0]) / den
        ok = (np.abs(den) > 1e-12) & (u >= -1e-9) & (u < 1 - 1e-9) & (s.FE[None, :, 2] == s.G[:, None]); return np.where(ok, t, np.nan)
    def medir(s, P):
        t = s.cruzar(P); t = np.where(t > 5e-3, t, np.nan)
        with np.errstate(all='ignore'): r = np.nanmin(np.where(np.isnan(t), np.inf, t), 1)
        return np.where(np.isfinite(r), r, 9.)
    def frente(s, P):
        """distância, para fora, até ao traço em frente"""
        t = -s.cruzar(P); t = np.where(t > 5e-3, t, np.inf); return np.nanmin(np.where(np.isnan(t), np.inf, t), 1)
    def igual(s, t):
        """uma linha direita tem uma só espessura (a do meio): junto aos cantos a medida apanha a outra haste"""
        t = t.copy()
        for k in s.retas:
            if len(k) == 5 and t[k].max() < 1.75 * s.h and np.ptp(t[k]) > .12 * s.h:   # um traço que afila de uma ponta à outra: a espessura vai mudando
                x = np.arange(5.); a, c = np.polyfit(x, t[k], 1); f = a * x + c
                if np.abs(f - t[k]).max() < .06 * s.h: t[k] = f; continue
            b = t[k][t[k] < 1.75 * s.h]; t[k] = np.median(b) if len(b) >= 2 else np.median(t[k])
        return t
    def folga(s, P, gmin):
        """quanto pode cada traço engordar até o branco chegar ao mínimo, na reta que atravessa a letra por ele"""
        X = s.cruzar(P); r = np.full(len(X), 9.); n = s.normais(P)
        for i, x in enumerate(X):
            x = np.sort(x[np.isfinite(x)]); x = np.concatenate([[0.], x[np.abs(x) > 5e-3]]); x.sort()
            if len(x) < 4 or len(x) % 2: continue
            d = np.diff(x); tinta, branco = d[0::2], d[1::2]
            nt = (tinta < 2 * s.h).sum() or 1; deitada = abs(n[i, 1]) > .7
            r[i] = max(0., (branco.sum() - gmin * len(branco)) / (nt if deitada else max(1, nt - 1 + .3)))
        return r
    def alargar(s, P0, T, k, gmin):
        """largura mínima para os brancos caberem: linhas horizontais pela letra"""
        n = s.normais(s.p); v = np.abs(n[:, 0]) > .8; pior = 1.
        X = s.cruzar(P0); q = []
        for i in np.where(v & (s.G == s.maior) & (s.t < 1.7 * s.h))[0]:
            x = np.sort(X[i][np.isfinite(X[i])]); x = np.concatenate([[0.], x[np.abs(x) > 5e-3]]); x.sort()
            if len(x) < 4 or len(x) % 2: continue
            d = np.diff(x); nt = len(x) // 2; q.append((nt * T + (nt - 1) * gmin) / max(1e-6, x[-1] - x[0] + (T - d[0::2].mean()) * .5))
        return max(1., np.percentile(q, 35)) if q else pior
    def resolver(s, P0, alvo, fixo, livres, its=7, y=None):
        """P0: a letra já esticada. alvo: espessura pedida em cada amostra (nan = ponta de traço).
        Cada lado anda paralelo a si próprio; quando as duas pontas viram, o lado encurta ou estica o que um paralelo pede."""
        N = len(P0); n = s.normais(P0); I, J, _, cv = np.array(s.lados).T; cv = cv.astype(bool); v = P0[J] - P0[I]; l = np.hypot(*v.T); u = v / np.maximum(l, 1e-9)[:, None]; m = len(I); r = np.arange(m)
        ant, seg = np.empty(N, int), np.empty(N, int); seg[I] = r; ant[J] = r   # o lado que chega e o que sai de cada ponto
        ux, uy = u[ant], u[seg]; gira = np.arctan2(ux[:, 0]*uy[:, 1] - ux[:, 1]*uy[:, 0], (ux * uy).sum(1)); canto = np.tan(np.clip(-gira, -1.9, 1.9) / 2)
        estica = canto[I] + canto[J]; C = (s.M[:, I] * s.M[:, J]).T; C = C / np.maximum(C.sum(1), 1e-9)[:, None]
        w = np.sqrt(np.maximum(s.L, .002) / s.h); K = len(s.M); A = [np.concatenate([s.M * n[:, :1], s.M * n[:, 1:]], 1) * w[:, None]]
        rel = l / s.h; tp = s.pontas_l & (l < 1.5 * s.h); perp = np.where(cv, 1., 2.5) / np.maximum(rel, .1) ** .5 * np.minimum(rel + .05, 1.5) ** .5; tang = np.where(tp, 2., np.where(cv, .5, np.where(rel < .3, 1.0, .15)))
        for e, c in ((np.stack([-u[:, 1], u[:, 0]], 1), perp), (u, tang)):
            B = np.zeros((m, 2 * N))
            for x in (0, 1): np.add.at(B, (r, J + x * N), e[:, x] * c); np.add.at(B, (r, I + x * N), -e[:, x] * c)
            A.append(B)
        qr = l * (s.__dict__.get('_r', 1.) - 1) * .9   # a ponta de um traço fica com a largura do traço
        fx = np.where(fixo)[0]; Z = np.zeros((len(fx), 2 * N)); Z[np.arange(len(fx)), fx + N] = 25; A.append(Z); A.append(np.eye(2 * N) * .02); A = np.concatenate(A)
        Q = np.linalg.inv(A.T @ A) @ A.T; G1, G2 = Q[:, :K] * w, Q[:, K + m:K + 2*m] * tang; G3 = 0 if y is None else Q[:, K + 2*m:K + 2*m + len(fx)] @ ((y - P0[:, 1])[fx] * 25); med = ~np.isnan(alvo)
        t = s.igual(s.medir(P0)); d = np.where(med, (np.nan_to_num(alvo) - np.where(t > 8, 0, t)) / 2, livres); d = np.clip(d, -.6 * np.minimum(t, 1.5 * s.h), .3); sl = s.__dict__.get('_solto', 1.4); d0 = np.abs(d) * sl + .012
        for it in range(its):
            V = (G1 @ d + G2 @ np.where(tp, qr, np.maximum((C @ d) * estica, -.85 * l)) + G3).reshape(2, N).T; P = P0 + V
            if it == its - 1: break
            t2 = s.igual(s.medir(P)); e = np.where(med & (t2 < 2.2 * s.h), np.nan_to_num(alvo) - t2, 0); d = np.clip(d + np.clip(e, -.3 * s.h, .3 * s.h) * .35, np.where(d < 0, -d0, -.3 * d0), np.where(d < 0, .3 * d0, d0))
        return P
    def cantos(s):
        """vértices metidos para dentro da tinta: onde um traço entra noutro"""
        if not hasattr(s, 'vcs'):
            s.vcs = []; v = {}; I, J, _, _ = np.array(s.lados).T; ant = {j: i for i, j in zip(I, J)}; seg = {i: j for i, j in zip(I, J)}
            for i in range(len(s.p)):
                if not s.on[i] or i not in ant: continue
                a, b = s.p[i] - s.p[ant[i]], s.p[seg[i]] - s.p[i]; g = np.degrees(np.arctan2(a[0]*b[1] - a[1]*b[0], a @ b))
                if abs(g) > 32: s.vcs.append((i, ant[i], seg[i], g > 0))
        return s.vcs
    def fundura(s, P, i, a, b):
        """tinta que sobra por trás de um vértice desses, na direção da bissetriz"""
        u, w = P[a] - P[i], P[b] - P[i]; D = -(u / (np.hypot(*u) + 1e-9) + w / (np.hypot(*w) + 1e-9)); l = np.hypot(*D)
        if l < 1e-6: return 9.
        D /= l; A = s.F @ P; p, q = A[s.FE[:, 0]], A[s.FE[:, 1]]; E = q - p; w = p - P[i]; den = D[0] * E[:, 1] - D[1] * E[:, 0]
        with np.errstate(divide='ignore', invalid='ignore'): t = (w[:, 0] * E[:, 1] - w[:, 1] * E[:, 0]) / den; u = (w[:, 0] * D[1] - w[:, 1] * D[0]) / den
        t = t[(np.abs(den) > 1e-12) & (u >= -1e-6) & (u <= 1 + 1e-6) & (t > 1e-4)]; return t.min() if len(t) else 0.
    def reparar(s, P, ys, T):
        """onde dois traços se juntam por um fio, ou o contorno se atravessa, o vértice da junção volta um pouco para onde estava no original"""
        vs = s.cantos(); f0 = s.__dict__.setdefault('f0', {i: s.fundura(s.p, i, a, b) for i, a, b, d in vs if d}); need = lambda i: max(1e-4, min(f0[i] * .8, max(.5 * T, .02)))
        def mal(P): return s.cruza(P) + sum(max(0., 1 - s.fundura(P, i, a, b) / need(i)) for i, a, b, d in vs if d and f0[i] < 9)
        m = mal(P)
        if m < .15 or T > s.h * 1.05 and not s.cruza(P): return P, s.cruza(P)
        for volta in range(4):
            best = None; s.cruza(P); on = s.onde
            for i, a, b, d in vs:
                if not ((d and f0[i] < 9 and s.fundura(P, i, a, b) < need(i)) or (len(on) and np.hypot(*(on - P[i]).T).min() < 1.3 * s.h)): continue
                x0 = (P[a, 0] + P[b, 0] - s.p[a, 0] - s.p[b, 0]) / 2   # o original, levado para onde estão agora os vizinhos
                for alvo in (s.p[i] + [0, ys[i] - s.p[i, 1]], s.p[i] + [x0, 0], np.array([s.p[i, 0], P[i, 1]]), np.array([P[i, 0], s.p[i, 1]])):
                    for lam in (.35, .7, 1.):
                        Q = P.copy(); Q[i] += (alvo - P[i]) * lam
                        if s.preso[i]: Q[i, 1] = P[i, 1]
                        n = mal(Q) + .3 * np.hypot(*(Q[i] - P[i])) / s.h
                        if best is None or n < best[0]: best = n, Q
            if len(on):   # ou volta a junção inteira, com os pontos à volta
                for z in on[:3]:
                    for raio in (.6, 1.1, 1.7):
                        w = np.clip(1.4 - np.hypot(*(P - z).T) / (raio * s.h), 0, 1); w0 = np.clip(1.4 - np.hypot(*(s.p - z).T) / (raio * s.h), 0, 1); w = np.maximum(w, w0 * (w > 0))
                        w[s.preso] *= .15
                        if w.sum() < 1: continue
                        o = np.stack([s.p[:, 0], ys], 1); d = ((P - o) * w[:, None]).sum(0) / w.sum(); d[1] = 0
                        for lam in (.5, 1.):
                            Q = P + (o + d - P) * (w * lam)[:, None]; Q[s.preso, 1] = P[s.preso, 1]; n = mal(Q) + .3 + .5 * raio * lam
                            if n < best[0] if best else True: best = n, Q
            if best is None or best[0] > m - .1: break
            P = best[1]; m = mal(P)
            if m < .15: break
        return P, s.cruza(P)
    def cruza(s, P):
        """cruzamentos novos do contorno consigo próprio (os que o original já tinha não contam)"""
        def c(P):
            A = s.F @ P; a, b = A[s.FE[:, 0]], A[s.FE[:, 1]]; m = len(a); o = lambda p, q, r: (q[..., 0]-p[..., 0])*(r[..., 1]-p[..., 1]) - (q[..., 1]-p[..., 1])*(r[..., 0]-p[..., 0])
            I, J = np.triu_indices(m, 2); ok = (s.FE[I, 0] != s.FE[J, 1]) & (s.FE[I, 1] != s.FE[J, 0]) & (s.FE[I, 2] == s.FE[J, 2]); I, J = I[ok], J[ok]
            s.IJ = I, J; s.grd = 1; return (o(a[I], b[I], a[J]) * o(a[I], b[I], b[J]) < -1e-14) & (o(a[J], b[J], a[I]) * o(a[J], b[J], b[I]) < -1e-14)
        if not hasattr(s, 'ja'): s.ja = c(s.p)
        z = c(P) & ~s.ja; q = np.zeros(len(s.FE), bool); q[s.IJ[0][z]] = 1; q[s.IJ[1][z]] = 1
        s.onde = (s.F[s.FE[q, 0]] @ P) if z.any() else np.zeros((0, 2)); return int(z.sum())
    def desenhar(s, T, kx=1., fy=None, cresce=.72, gmin=.045, tmin=.021, script=False, mono=False, solto=1.4):
        """T: espessura da haste pedida; kx: largura; fy: função das alturas (y -> y novo). Devolve os pontos."""
        h = s.h; fy = fy or (lambda y: y); r = s._r = T / h; s._solto = solto; n = np.abs(s.normais(s.p)[:, 1]); x = np.minimum(1., s.t / h)
        if T < h: alvo = np.maximum(s.t * r ** x, np.minimum(s.t, tmin))
        else: alvo = s.t + (T - h) * (.1 + .9 * x) * (1 - (1 - cresce) * np.clip((n - .3) / .5, 0, 1))
        ac = np.array([s.acentos[g] for g in s.G]); alvo = np.where(ac & (T > h), s.t + (alvo - s.t) * .6, alvo)
        longa = (s.t > 1.75 * h) | s.lado; alvo = np.where(longa, np.nan, alvo)
        base = np.stack([s.p[:, 0], fy(s.p[:, 1])], 1); g0 = base[s.pg[s.maior]]
        P0 = base * [kx, 1]
        if not mono:
            k2 = s.alargar(P0, T * (1 if T < h else .97), kx, max(gmin, .3 * T if kx >= 1 else .22 * T)); k2 = min(k2, 1.25)
            if (T > h or kx < 1) and k2 > 1.01: P0 = base * [kx * k2, 1]
        for g in range(s.ng):   # um acento não se estica com a letra toda: muda só metade, à volta do seu centro
            if s.acentos[g] or s.ponto[g]:
                i = s.pg[g]; c = (P0[i, 0].min() + P0[i, 0].max()) / 2; q = P0[i, 0] - c; f = (np.ptp(s.p[i, 0]) / max(np.ptp(q), 1e-9)) ** (1. if s.ponto[g] else .5); P0[i, 0] = c + q * f
                y = s.p[i, 1]; m = (y.min() + y.max()) / 2; d = float(fy(np.array([y.min()]))[0]) - y.min(); P0[i, 1] = y + d   # e sobe ou desce inteiro
        cap = s.folga(P0, gmin); t0 = s.igual(s.medir(P0)); alvo = np.where(~np.isnan(alvo) & (alvo > t0), np.minimum(alvo, t0 + cap), alvo)
        ys = P0[:, 1].copy(); livres = np.where(s.ponta, (T - h) / 2 * .55, (T - h) / 2) * (1 if T > h else 0 if script else .3); a = alvo.copy()
        if T > h:   # a ponta de um traço virada para outro traço recua, para a abertura não se fechar
            fr = s.frente(P0); livres = np.where(np.isfinite(fr), np.minimum(livres, fr - (T - h) / 2 - np.minimum(max(gmin, .3 * T), fr * .85)), livres)
        for g in range(s.ng):   # estica-se ao alto o que o traço vai perder (ou ganhar), para o topo e a base acabarem onde estavam
            zs = sorted((float(fy(np.array([z]))[0]), l, np.nanmedian(np.append((a - t0)[k][~np.isnan(a[k])], [] if (~np.isnan(a[k])).any() else [0.])) / 2) for z, l, k, gg in s.zonas if gg == g)
            if zs:
                i = s.pg[g]; P0[i, 1] += np.interp(P0[i, 1], [z for z, _, _ in zs], [-l * dd for _, l, dd in zs])
                for z, l, k, gg in s.zonas:
                    if gg == g: livres[k] = 0
        for tent in range(7):
            P = s.resolver(P0, a, s.preso, livres, y=ys)
            for g in range(s.ng):   # nada passa do topo nem da base da letra
                i = s.pg[g]; y = s.p[i, 1]
                for z, l, _, gg in s.zonas:
                    if gg != g: continue
                    if l < 0 and abs(z - y.min()) < .022: P[i, 1] = np.maximum(P[i, 1], ys[i].min() - .001)
                    if l > 0 and abs(z - y.max()) < .022: P[i, 1] = np.minimum(P[i, 1], ys[i].max() + .001)
            c = s.cruza(P)
            if not c: break
            perto = np.sqrt((((s.M @ P)[:, None] - s.onde[None]) ** 2).sum(-1)).min(1) < (.9 if tent < 3 else .5) * h; livres = np.where(perto, livres * .4, livres)
            if tent > 1: a = np.where(perto & ~np.isnan(a) & ~s.reta, a + (t0 - a) * .3, a)   # só as curvas e os pormenores cedem: uma haste fica sempre com o peso das outras
        for g in range(s.ng):   # pés e topos em bico também chegam às suas alturas
            i = s.pg[g]
            if s.acentos[g] or s.ponto[g] or np.ptp(s.p[i, 1]) < 1.9 * h: continue
            y = (s.F @ P)[np.unique(s.FE[s.FE[:, 2] == g][:, 0]), 1]; q = np.stack([s.p[:, 0], fy(s.p[:, 1])], 1); yo = (s.F @ q)[np.unique(s.FE[s.FE[:, 2] == g][:, 0]), 1]
            if np.ptp(y) > .1: P[i, 1] = yo.min() + (P[i, 1] - y.min()) * np.ptp(yo) / np.ptp(y)
        P, c = s.reparar(P, ys, T); s.maus = c
        for g in range(s.ng):
            i = s.pg[g]
            if s.ponto[g]:   # pontos inteiros
                k = (T / h) ** (.85 if T < h else .6); q = P0[i]; c0 = (q.min(0) + q.max(0)) / 2
                if abs(q[:, 1].min()) < .06: c0[1] = q[:, 1].min()
                P[i] = c0 + (q - c0) * k
            if s.acentos[g]:
                yb = s.p[i, 1].min(); alto = yb > s.cx[s.maior][1][1] * .8
                if alto and not s.ponto[g]: P[i, 1] += P0[i, 1].min() - P[i, 1].min()   # engorda para cima
                if alto:
                    A = s.F @ P; f = s.FE; mi = A[f[f[:, 2] == g][:, 0]]; mb = A[f[f[:, 2] == s.maior][:, 0]]; x0, x1 = mi[:, 0].min() - .02, mi[:, 0].max() + .02; b = mb[(mb[:, 0] > x0) & (mb[:, 0] < x1)]
                    if len(b):
                        A0 = s.F @ s.p; m0 = A0[f[f[:, 2] == g][:, 0]]; b0 = A0[f[f[:, 2] == s.maior][:, 0]]; dist = lambda U, V: np.sqrt(((U[:, None] - V[None]) ** 2).sum(-1)).min()
                        q0 = min(.05, dist(m0, b0)); 
                        for _ in range(12):
                            if dist(mi, b) >= q0 or not q0: break
                            P[i, 1] += .008; mi = mi + [0, .008]
        if s.ng > 1 and not any(s.acentos) and T > h: P = s.separar(P)
        return P

    def separar(s, P):
        """as peças soltas (: ; « » aspas, o ponto do i e do !) não se tocam nos pesos pretos"""
        tr = lambda P, g: (s.F @ P)[np.unique(s.FE[s.FE[:, 2] == g][:, 0])]; dist = lambda U, V: np.sqrt(((U[:, None] - V[None]) ** 2).sum(-1)).min()
        c = np.array([(a + b) / 2 for a, b in s.cx]); d = np.ptp(c, 0); e = int(d[1] > d[0]); o = np.argsort(c[:, e])
        for a, b in zip(o, o[1:]):
            q = min(.75 * dist(tr(s.p, a), tr(s.p, b)), .06)
            for _ in range(40):
                A, B = tr(P, a), tr(P, b)
                if dist(A, B) >= q and (e or not s.poli(P).geom_type == 'Polygon'): break
                i = s.pg[a]; j = s.pg[b]
                if e and s.ponto[a] and np.ptp(s.p[j, 1]) > .3: t = P[j, 1].max(); P[j, 1] = t + (P[j, 1] - t) * .985   # ! e ?: encolhe a haste, o ponto fica na linha
                elif e: P[j, 1] += .006
                else:
                    for k in o[list(o).index(b):]: P[s.pg[k], 0] += .006
        return P
    def poli(s, P):
        from shapely.geometry import Polygon
        from shapely.ops import unary_union
        from shapely.validation import make_valid
        A = s.F @ P; f = s.FE[:, 0]; q = np.where(np.concatenate([[True], s.FE[:-1, 1] != s.FE[1:, 0]]))[0]; fora, buraco = [], []
        for a, b in zip(q, [*q[1:], len(f)]): c = A[f[a:b]]; (fora if area(c) < 0 else buraco).append(make_valid(Polygon(c)).buffer(0))
        return unary_union(fora).difference(unary_union(buraco)) if buraco else unary_union(fora)
    def topologia(s, P, e=.0015):
        """peças e buracos que se veem: um fio a menos de 3 milésimos conta como partido"""
        g = s.poli(P).buffer(-e); g = getattr(g, 'geoms', [g]); g = [q for q in g if q.area > 2e-5]; return len(g), sum(len([r for r in q.interiors if abs(area(np.array(r.coords))) > 4e-5]) for q in g)
    def viragens(s, P):
        I, J, _, _ = np.array(s.lados).T; v = P[J] - P[I]; r = np.zeros(len(P)); ant = np.empty(len(P), int); seg = ant.copy(); seg[I] = np.arange(len(I)); ant[J] = np.arange(len(I)); a, b = v[ant], v[seg]
        l = np.minimum(np.hypot(*a.T), np.hypot(*b.T)); return np.degrees(np.arctan2(a[:, 0]*b[:, 1] - a[:, 1]*b[:, 0], (a * b).sum(1))), l
    def nota(s, P, T, ref=None):
        """defeitos do desenho P (0 = nenhum): cruzamentos, peças partidas ou olhos fechados, curvas que ganharam bicos, hastes que falham a espessura"""
        o = ref or s; a0, l0 = o.viragens(o.p); a1, l1 = o.viragens(P); d = np.abs((a1 - a0 + 180) % 360 - 180)
        liso = np.abs(a0) < 32; bico = min(2.5, float((np.clip(d - 9, 0, 60)[liso] * np.clip((l1[liso] - .01) / .035, 0, 1)).sum()) / 40 + float((np.clip(d - 40, 0, 140)[~liso] * np.clip((l1[~liso] - .01) / .035, 0, 1)).sum()) / 60)
        if not hasattr(o, 'top0'): o.top0 = o.topologia(o.p, .0005)
        t = o.topologia(P); falta = abs(t[0] - o.top0[0]) + abs(t[1] - o.top0[1]); v = np.abs(o.t / o.h - 1) < .35; m = o.igual(o.medir(P))[v]; m = m[m < 8]
        fora = float(np.minimum(np.abs(m - T) / min(T, o.h), 1).mean()) if len(m) else 0.; return 3 * falta + bico + 6 * max(0, fora - .15) + .5 * min(4, o.cruza(P))

    def redesenhar(s, T, **o):
        """a letra noutra espessura, à largura normal. Se o desenho direto sair com defeitos, experimentam-se caminhos mais prudentes e fica o melhor"""
        def dois(t):   # em dois passos
            m = (s.h * T) ** .5; Q = s.desenhar(m, **o); q = Letra(Q, s.ends, s.on, m, **s.cx0); return q.desenhar(T, **o) if len(q.zonas) == len(s.zonas) else Q
        def meio(k): return s.p + (s.desenhar(s.h + (T - s.h) * k, **o) - s.p) * min(1 / k, 1 + .6 * (1 - k))
        melhor = None
        for i, f in enumerate((lambda: s.desenhar(T, **o), lambda: s.desenhar(T, solto=2.4, **o), lambda: dois(T), lambda: s.desenhar(T, cresce=.5, **o), lambda: s.desenhar(T, cresce=.55, gmin=.03, tmin=.03, **o), lambda: meio(.75), lambda: meio(.5), lambda: meio(.3), lambda: meio(.15))):
            P = f(); n = s.nota(P, T) + .05 * i
            if s.__dict__.get('ver'): print('   ', i, round(n, 2), s.topologia(P), s.top0, s.cruza(P))
            if melhor is None or n < melhor[1] - .1: melhor = P, n
            if n < .4: break
        P = s.direitas(melhor[0]); n = s.nota(P, T); return (P, n) if n < melhor[1] - .3 else melhor

    def direitas(s, P):
        """uma reta comprida que saiu torta (só uma das pontas acompanhou a espessura) volta à direção do original, pela ponta que mais andou"""
        P = P.copy()
        for a, n in zip([0, *(e + 1 for e in s.ends[:-1])], np.diff([-1, *s.ends])):
            for i in range(n):
                u, v = a + i, a + (i + 1) % n; d0 = s.p[v] - s.p[u]; L0 = np.hypot(*d0)
                if not (s.on[u] and s.on[v]) or L0 < 2 * s.h: continue
                d1 = P[v] - P[u]; x = abs(d0[0] * d1[1] - d0[1] * d1[0]) / L0 / max(1e-6, np.hypot(*d1))
                if not .045 < x < .5: continue   # entre 2,5 e 30 graus
                nn = np.array([-d0[1], d0[0]]) / L0; mu, mv = (P[u] - s.p[u]) @ nn, (P[v] - s.p[v]) @ nn
                if abs(mu) > abs(mv): P[v] += nn * (mu - mv)
                else: P[u] += nn * (mv - mu)
        return P
