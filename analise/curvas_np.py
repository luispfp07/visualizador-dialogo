# -*- coding: utf-8 -*-
"""
Curvas da voz (volume, tom, harmonia) só com numpy, para correr no browser (Pyodide),
onde não há Parselmouth/Praat. Seguem os algoritmos do Praat usados no caderno:
  - volume: Sound: To Intensity (75 Hz, passo 10 ms)
  - tom: Sound: To Pitch (ac) (70–600 Hz, Boersma 1993, com o caminho de Viterbi)
  - harmonia: Sound: To Harmonicity (cc) (75 Hz)
Não são iguais ao Praat ao centésimo; o teste compara as medidas por palavra com as do caderno.
A curva de agudos é a mesma do caderno (dialogo_voz.curva_agudos).
"""
import numpy as np

PASSO = 0.01


def _quadros(n_amostras, sr, janela_s, passo=PASSO):
    """Centros dos quadros como no Praat: tantos quanto cabem, centrados na duração."""
    dur = n_amostras / sr
    n = int(np.floor((dur - janela_s) / passo)) + 1
    if n < 1:
        return np.array([dur / 2])
    t1 = (dur - (n - 1) * passo) / 2
    return t1 + passo * np.arange(n)


def _janelas(x, centros, sr, L):
    """Matriz (quadros × L) com as amostras de cada quadro (zeros fora do som)."""
    ini = np.round(centros * sr).astype(int) - L // 2
    pad = np.concatenate([np.zeros(L), x, np.zeros(L)])
    idx = ini[:, None] + L + np.arange(L)[None, :]
    return pad[idx]


def intensidade(x, sr, minimo=75.0):
    janela = 6.4 / minimo
    L = int(round(janela * sr)) | 1
    t = _quadros(len(x), sr, janela)
    # janela de Kaiser-Bessel do Praat
    u = np.linspace(-1, 1, L)
    b = np.i0(2 * np.pi ** 2 + 0.5)
    w = (np.i0((2 * np.pi ** 2 + 0.5) * np.sqrt(np.clip(1 - u * u, 0, None))) - 1) / (b - 1)
    out = np.empty(len(t))
    for k in range(0, len(t), 4000):
        F = _janelas(x, t[k:k + 4000], sr, L)
        F = F - F.mean(1, keepdims=True)
        out[k:k + 4000] = (F * F * w).sum(1) / w.sum()
    db = 10 * np.log10(np.maximum(out, 1e-30) / 4e-10)
    db[out <= 1e-20] = np.nan
    return t, db


def _ac_quadros(F, nfft):
    S = np.fft.rfft(F, nfft, axis=1)
    return np.fft.irfft(np.abs(S) ** 2, nfft, axis=1)


def tom_ac(x, sr, chao=70.0, teto=600.0, max_cand=15, silencio=0.03, vozeamento=0.45,
           custo_oitava=0.01, salto_oitava=0.35, custo_vozeado=0.14):
    janela = 3.0 / chao
    L = int(round(janela * sr))
    t = _quadros(len(x), sr, janela)
    nfft = 1 << int(np.ceil(np.log2(L * 1.5)))
    w = np.hanning(L)
    rw = _ac_quadros(w[None, :], nfft)[0]
    rw = rw / rw[0]
    lag_min = max(2, int(np.floor(sr / teto)))
    lag_max = min(L // 2, int(np.ceil(sr / chao)))
    pico_global = np.max(np.abs(x)) or 1.0
    cands_f, cands_r = [], []
    for k in range(0, len(t), 2000):
        F = _janelas(x, t[k:k + 2000], sr, L)
        F = F - F.mean(1, keepdims=True)
        pico_local = np.max(np.abs(F), 1)
        r = _ac_quadros(F * w, nfft)
        r0 = r[:, :1].copy(); r0[r0 <= 0] = 1
        r = r[:, :lag_max + 2] / r0 / rw[:lag_max + 2]
        for q in range(r.shape[0]):
            rq = r[q]
            seg = rq[lag_min:lag_max + 1]
            m = np.where((seg[1:-1] > seg[:-2]) & (seg[1:-1] >= seg[2:]) & (seg[1:-1] > 0.5 * vozeamento))[0] + lag_min + 1
            fs, rs = [], []
            for i in m:
                a, b_, c = rq[i - 1], rq[i], rq[i + 1]
                d = a - 2 * b_ + c
                dx = 0.5 * (a - c) / d if d != 0 else 0.0
                lag = i + dx
                rr = min(b_ - 0.25 * (a - c) * dx, 1.0 / (b_ if b_ > 1 else 1) * b_) if b_ > 1 else b_ - 0.25 * (a - c) * dx
                f = sr / lag
                if chao <= f <= teto:
                    fs.append(f); rs.append(rr + custo_oitava * np.log2(f / chao))
            if len(fs) > max_cand - 1:
                o = np.argsort(rs)[::-1][:max_cand - 1]
                fs = [fs[i] for i in o]; rs = [rs[i] for i in o]
            rel = pico_local[q] / pico_global
            sem_voz = vozeamento + max(0.0, 2 - rel / (silencio / (1 + vozeamento)))
            cands_f.append([0.0] + fs); cands_r.append([sem_voz] + rs)
    # caminho de Viterbi
    n = len(t)
    melhor = [np.array(cands_r[0])]
    de = [None]
    for i in range(1, n):
        f0, f1 = np.array(cands_f[i - 1]), np.array(cands_f[i])
        v0, v1 = f0 > 0, f1 > 0
        custo = np.zeros((len(f1), len(f0)))
        ambos = v1[:, None] & v0[None, :]
        with np.errstate(divide='ignore', invalid='ignore'):
            lj = np.abs(np.log2(np.where(ambos, f1[:, None] / np.where(v0, f0, 1)[None, :], 1)))
        custo[ambos] = salto_oitava * lj[ambos]
        custo[v1[:, None] ^ v0[None, :]] = custo_vozeado
        tot = melhor[-1][None, :] - custo
        j = tot.argmax(1)
        de.append(j)
        melhor.append(tot[np.arange(len(f1)), j] + np.array(cands_r[i]))
    hz = np.zeros(n)
    j = int(melhor[-1].argmax())
    for i in range(n - 1, -1, -1):
        hz[i] = cands_f[i][j]
        if i: j = int(de[i][j])
    return t, hz


def harmonia_cc(x, sr, minimo=75.0, silencio=0.1, periodos=1.0):
    """HNR em dB por quadro (correlação cruzada normalizada, como Harmonicity (cc)); -200 sem voz."""
    W = int(round(periodos / minimo * sr))
    lag_max = int(np.ceil(sr / minimo))
    lag_min = max(2, int(sr / 600))
    janela = periodos / minimo + 1.0 / minimo
    t = _quadros(len(x), sr, janela)
    pico_global = np.max(np.abs(x)) or 1.0
    N = W + lag_max
    nfft = 1 << int(np.ceil(np.log2(N + W)))
    out = np.full(len(t), -200.0)
    for k in range(0, len(t), 2000):
        tt = t[k:k + 2000]
        F = _janelas(x, tt - (lag_max / 2) / sr, sr, N)  # quadro + atraso
        A = F[:, :W]
        cc = np.fft.irfft(np.conj(np.fft.rfft(A, nfft, axis=1)) * np.fft.rfft(F, nfft, axis=1), nfft, axis=1)[:, :lag_max + 1]
        e = np.cumsum(np.concatenate([np.zeros((F.shape[0], 1)), F * F], 1), 1)
        eB = e[:, W:W + lag_max + 1] - e[:, :lag_max + 1]
        eA = eB[:, :1]
        with np.errstate(divide='ignore', invalid='ignore'):
            r = cc / np.sqrt(eA * eB)
        r = np.nan_to_num(r[:, lag_min:], nan=0.0)
        rm = np.clip(r.max(1), 0, 0.999999)
        rel = np.max(np.abs(A), 1) / pico_global
        ok = (rel >= silencio) & (rm > 0)
        out[k:k + 2000][ok] = 10 * np.log10(rm[ok] / (1 - rm[ok]))
    return t, out


def curvas_de_amostras(x, sr, curva_agudos):
    """O mesmo dicionário que dialogo_voz.curvas(), a partir de amostras mono."""
    x = np.asarray(x, dtype=np.float64)
    t_db, db = intensidade(x, sr)
    t_hz, hz = tom_ac(x, sr)
    t_hnr, hnr = harmonia_cc(x, sr)
    t_ag, ag = curva_agudos(x, float(sr))
    return {"t_db": t_db, "db": db, "t_hz": t_hz, "hz": hz, "t_hnr": t_hnr, "hnr": hnr,
            "t_ag": t_ag, "ag": ag, "duracao": len(x) / sr}
