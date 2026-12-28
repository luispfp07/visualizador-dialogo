# -*- coding: utf-8 -*-
"""
Cola entre os modelos que correm no browser e as regras do caderno (dialogo_voz.py, sem mudanças).
Corre no Pyodide, dentro do trabalhador da análise. Faz o mesmo que a célula 4 do caderno Kaggle
a partir do ponto em que há palavras, vozes e áudio.
"""
import copy
import numpy as np
import dialogo_voz as dv
import curvas_np as cn


def agrupar(E, n):
    """Agrupamento aglomerativo (distância do cosseno, ligação média) em n grupos. Devolve rótulos 0..n-1."""
    E = np.asarray(E, dtype=float)
    k = len(E)
    if k == 0:
        return []
    n = max(1, min(n, k))
    X = E / np.maximum(np.linalg.norm(E, axis=1, keepdims=True), 1e-12)
    D = 1 - X @ X.T
    np.fill_diagonal(D, np.inf)
    tam = np.ones(k)
    vivo = np.ones(k, dtype=bool)
    grupo = np.arange(k)
    for _ in range(k - n):
        Dm = np.where(vivo[:, None] & vivo[None, :], D, np.inf)
        i, j = np.unravel_index(np.argmin(Dm), D.shape)
        i, j = min(i, j), max(i, j)
        novo = (tam[i] * D[i] + tam[j] * D[j]) / (tam[i] + tam[j])   # Lance–Williams (média)
        D[i, :] = novo; D[:, i] = novo; D[i, i] = np.inf
        D[j, :] = np.inf; D[:, j] = np.inf
        tam[i] += tam[j]; vivo[j] = False
        grupo[grupo == j] = i
    _, rot = np.unique(grupo, return_inverse=True)
    # renumerar pela ordem em que cada grupo aparece
    ordem, mapa = [], {}
    for r in rot:
        if r not in mapa:
            mapa[r] = len(mapa)
    return [mapa[r] for r in rot]


def separar_vozes(segs, E, n, af=dv.AFINACAO):
    """segs: [[a, b], …] dos troços de fala; E: impressão digital de cada troço. Como o caderno:
    procura n + 1 vozes, junta as mais parecidas até n; se as juntadas forem pouco parecidas, separa em n."""
    if n <= 1 or len(segs) < 2:
        return [(a, b, "SPEAKER_00") for a, b in segs], {}, {"pedidas": n, "encontradas": 1}
    E = np.asarray(E, dtype=float)

    def rotulos(m):
        return agrupar(E, m)

    lab = rotulos(n + 1)
    emb = {f"SPEAKER_{g:02d}": E[[i for i, l in enumerate(lab) if l == g]].mean(0).tolist() for g in sorted(set(lab))}
    mapa, juncoes = dv.fundir_vozes(emb, n, af.get("voz_fundir_semelhanca", 0.0))
    info = {"pedidas": n, "encontradas": len(set(lab)), "juntas": juncoes, "exclusiva": False}
    if juncoes and min(j[2] for j in juncoes) < af.get("voz_fundir_min", 0.45):
        lab = rotulos(n)
        mapa, info["juntas"] = {}, [("recusadas", juncoes)]
    trocos = [(float(a), float(b), f"SPEAKER_{l:02d}") for (a, b), l in zip(segs, lab)]
    return trocos, mapa, info


def palavras(words, trocos, mapa, n):
    """words: [{word, start, end, score}] do Whisper. Devolve a lista de palavras com voz (A, B, C…)."""
    ws = dv.palavras_de_whisperx({"segments": [{"words": list(words)}]})
    info = {}
    if n > 1:
        dv.vozes_das_palavras(ws, trocos, mapa)
        info["palavras_corrigidas"] = dv.suavizar_vozes(ws)
        info["frases_inteiras"] = dv.frases_inteiras(ws)
    dv.nomear_vozes(ws)
    return ws, info


def curvas(x16, sr=16000):
    return cn.curvas_de_amostras(np.asarray(x16, dtype=np.float64), sr, dv.curva_agudos)


def pedidos_de_emocao(ws, c, idioma):
    """1.ª passagem: descobre as frases e devolve os trechos (a, b) para a emoção do som e os textos para a do texto."""
    trechos, textos = [], []

    def emo(a, b):
        trechos.append((float(a), float(b)))
        return None

    def txt(s):
        textos.append(s)
        return None

    dv.construir(copy.deepcopy(ws), c, idioma=idioma, emocao_fn=emo, texto_fn=txt)
    return trechos, textos


def construir(ws, c, idioma, emocoes, textos_resposta, origem, tempos):
    """2.ª passagem: as mesmas frases, agora com as emoções calculadas no browser."""
    respostas = dict(textos_resposta or {})
    fila = list(emocoes or [])

    def emo(a, b):
        return fila.pop(0) if fila else None

    texto_fn = (lambda s: respostas.get(s)) if respostas else None
    return dv.construir(copy.deepcopy(ws), c, idioma=idioma, emocao_fn=emo, texto_fn=texto_fn, origem=origem, tempos=tempos)
