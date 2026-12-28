# -*- coding: utf-8 -*-
"""
Visualizador de Diálogo — P0: análise da voz.

Recebe o áudio (já isolado) e o resultado da transcrição/vozes e devolve um
ficheiro de dados por palavra, que a demo do lettering lê.

Este ficheiro tem só a parte "nossa" (medidas, frases, formato). Os modelos
(Demucs, WhisperX, pyannote, emotion2vec) são chamados no notebook.
"""
import json
import math
import re
import unicodedata
from datetime import datetime, timezone

import numpy as np

FORMATO = "dialogo-voz"
VERSAO = 1

# ----------------------------------------------------------------------------
# Afinações (todas podem ser mudadas no notebook)
# ----------------------------------------------------------------------------
AFINACAO = {
    # frases
    "pausa_nova_frase": 0.6,     # s de silêncio que obrigam a começar frase nova
    "pausa_pontuacao": 0.15,     # depois de . ? ! basta esta pausa para nova frase
    "max_palavras_frase": 10,    # frases maiores são partidas (de preferência numa vírgula)
    "pausa_dramatica_max": 3.0,  # a meio de uma frase (sem ponto final, palavra seguinte em minúscula) só uma pausa maior do que isto parte a fala
    # ritmo (sílabas por segundo, só tempo a falar)
    "ritmo_lento": 3.0,          # vale 0
    "ritmo_rapido": 8.0,         # vale 1
    # intensidade = esforço vocal (volume + agudos + tom)
    "peso_volume": 0.20,         # parte do volume (dB) na intensidade (pouco: no cinema a mistura iguala gritos e falas calmas)
    "peso_agudos": 0.55,         # parte do timbre: energia 1–5 kHz face a 0–1 kHz (um grito tem mais agudos, mesmo se a mistura o baixou)
    "peso_tom": 0.25,            # parte do tom (subir a voz) na intensidade
    "peso_video": 0.5,           # volume: 0 = só comparado com a própria voz, 1 = só com o vídeo inteiro
    "agudos_calmo_db": -18.0,    # agudos de uma fala calma (vale 0)   ← a calibrar com a tabela de diagnóstico
    "agudos_grito_db": 0.0,      # agudos de um grito (vale 1)          ← a calibrar com a tabela de diagnóstico
    "peso_agudos_absoluto": 0.6, # agudos: parte medida contra os valores acima (o resto é relativo ao vídeo)
    "tom_max_semitons": 6.0,     # +6 semitons acima do normal da voz = máximo
    "suavizar": 0.35,            # parte da intensidade que vem das palavras vizinhas da mesma voz (evita palavras soltas a encolher a meio de um grito)
    # vogal prolongada
    "prolongar_s_por_silaba": 0.38,
    "prolongar_vs_mediana": 2.2,
    # emoção
    "limiar_emocao": 0.35,       # abaixo disto a frase fica "neutro"
    "emocao_min_s": 1.0,         # trechos mais curtos são alargados para dar contexto ao modelo
    # momentos de ênfase: 1 a 3 palavras seguidas destacadas DENTRO da frase (a frase não é partida)
    "momento_max_palavras": 3,
    "momento_vizinha_fator": 0.7, # uma vizinha colada com destaque >= isto × limiar junta-se ao momento
    "momento_limiar": 1.0,       # destaque a partir do qual a palavra vira "momento" (mais baixo = mais momentos)
    "momento_min_palavras": 3,   # frases mais curtas do que isto não são partidas por um momento
    "momento_pct": 3.0,          # só as palavras no topo X% do destaque do vídeo podem ser momento
    "momento_intervalo_s": 10.0, # no máximo 1 momento por voz a cada X segundos
    "sussurro_sopro_min": 0.85,  # SUSSURRO (8 dez): sopro da palavra (voz sem tom + pouca harmonia) a partir do qual pode ser sussurro
    "sussurro_db_abaixo": 10.0,   # ... e tem de estar pelo menos X dB abaixo do volume mediano da sua voz
    "sussurro_frase_pct": 0.6,   # a frase é sussurro se pelo menos esta fração das palavras o for
    "momento_int_min": 0.55,     # momento FORTE: tem de ser dito com força (enche o ecrã)
    "momento_calmo_int_max": 0.45, # momento CALMO: dito baixo, mas destacado por ser esticado, isolado por pausas ou num tom que salta
    "momento_calmo_pausa": 0.3,  # pausa (s) antes E depois para a palavra contar como "suspensa"
    "pausa_dramatica_min": 0.6,  # pausa (s) a meio de uma frase por acabar, antes de uma palavra dita sem subir a força: momento CALMO
    "pausa_dramatica_subida": 0.08, # "sem subir a força": a palavra depois da pausa pode estar até X acima das vizinhas
    # duração máxima de uma palavra: o alinhamento às vezes estica a última palavra antes de um silêncio
    # e engole o que vem a seguir (ex.: "reasonable." com 3,9 s apanhava o grito "Halt!" de outra voz)
    "palavra_s_base": 0.35, "palavra_s_por_letra": 0.11, "palavra_s_min": 0.9, "palavra_s_max": 2.0,
    "micro_pausa": 0.12,         # s: uma pausa curta junto à palavra também conta como ênfase
    # entoação
    "reset_tom_st": 4.0,         # o tom volta a subir pelo menos isto (semitons) depois de uma pausa: frase nova
    "reset_pausa": 0.25,         # pausa mínima para o reset de tom contar
    # vozes (1 dez)
    "voz_troca_min_palavras": 2, # uma troca de voz mais curta do que isto…
    "voz_troca_min_s": 0.4,      # …e do que isto (s)…
    "voz_troca_pausa": 0.25,     # …colada às vizinhas (pausas menores que isto) é erro do modelo: volta à voz vizinha
    "voz_fundir_min": 0.45,      # juntar vozes a mais só se forem pelo menos isto parecidas (a mesma pessoa); senão separa com o número exato
    "voz_fundir_semelhanca": 0.0,
    "voz_frase_max_palavras": 3, # uma frase (entre . ? !) não se divide entre vozes: a parte que não é da voz principal, com até X palavras, passa para ela  # 0 = só junta vozes a mais; >0 (ex.: 0.85) também junta vozes parecidas acima disto
    # frases (1 dez)
    "pausa_frase_fator": 3.0,    # pausa que abre frase = fator × pausa típica entre palavras da própria voz…
    "pausa_frase_min": 0.45,     # …nunca menos do que isto (s)
    "pausa_frase_max": 0.85,     # …nem mais do que isto (s)
    "corte_pausa_min": 0.2,      # frase comprida só é partida numa vírgula ou numa pausa pelo menos deste tamanho (s)
    "max_palavras_tolerancia": 3,
    "pausa_funcional_fator": 2.0,  # depois de "a", "the", "your"… só se abre frase nova com uma pausa X vezes maior (pausa dramática a meio da ideia)  # sem vírgula nem pausa, uma frase pode ir até max_palavras_frase + isto
    # emoção (1 dez)
    "emocao_peso_texto": 0.35,   # parte da emoção que vem do texto (o resto vem do som)
    "emocao_contexto": 0.35,     # parte que vem das frases vizinhas da mesma voz (a emoção não salta a cada frase)
    "emocao_contexto_s": 8.0,    # até que distância (s) as vizinhas contam
    # modo de falar (perfil da voz: Dito / Dito Serif) — LIMIARES POR CALIBRAR com vídeos reais
    "perfil_expressiva": 0.62,   # expressividade acima disto: voz expressiva (Dito Serif)
    "perfil_regular": 0.38,      # abaixo disto: voz regular (Dito contido)
    # onda contínua (8 dez): séries no tempo para a onda sonora que se transforma no texto
    "onda_passo": 0.025,         # s entre amostras (40 por segundo)
    "onda_margem": 0.06,         # s antes/depois de cada palavra que ainda contam como fala dessa voz
    "onda_pausa_min": 0.2,       # pausa (s) entre palavras da mesma voz que fica na lista de pausas (barras em espera)
    "onda_pausa_max": 3.0,       # pausas maiores do que isto já não são "a meio da fala"
}

EMOCOES = ["neutro", "alegria", "tristeza", "raiva", "medo", "surpresa", "nojo"]

# rótulos do emotion2vec (9 classes) -> 7 emoções do projeto
EMO_MAPA = {
    "angry": "raiva", "disgusted": "nojo",
    "fearful": "medo",
    "happy": "alegria", "surprised": "surpresa",
    "sad": "tristeza",
    "neutral": "neutro", "other": "neutro", "unknown": "neutro", "<unk>": "neutro",
    # modelos de texto (j-hartmann/emotion-english-distilroberta-base, MilaNLProc/xlm-emo-t)
    "anger": "raiva", "disgust": "nojo", "fear": "medo", "joy": "alegria",
    "sadness": "tristeza", "surprise": "surpresa",
}

# ----------------------------------------------------------------------------
# Texto: sílabas e vogal tónica (aproximações simples, corrigíveis à mão)
# ----------------------------------------------------------------------------
_VOG = set("aeiouáéíóúâêôãõàüy")
_ACENTO = set("áéíóúâêôãõ")


def _grupos_vogais(palavra):
    """Posições (início, fim) de cada grupo de vogais seguidas."""
    low = palavra.lower()
    grupos, i = [], 0
    while i < len(low):
        c = low[i]
        # "qu"/"gu" antes de e/i: o u não conta
        if c in "uü" and i > 0 and low[i - 1] in "qg" and i + 1 < len(low) and low[i + 1] in "eéêiíy":
            i += 1
            continue
        if c in _VOG:
            j = i
            while j + 1 < len(low) and low[j + 1] in _VOG:
                j += 1
            grupos.append((i, j))
            i = j + 1
        else:
            i += 1
    return grupos


def silabas(palavra):
    letras = [c for c in palavra if c.isalpha()]
    if not letras:
        return 0
    return max(1, len(_grupos_vogais(palavra)))


def indice_tonica(palavra, idioma="pt"):
    """Índice (no texto da palavra) da vogal que se prolonga. -1 se não houver."""
    low = palavra.lower()
    for i, c in enumerate(low):
        if c in _ACENTO:
            return i
    g = _grupos_vogais(palavra)
    if not g:
        return -1
    if len(g) == 1 or not idioma.startswith("pt"):
        return g[0][0]
    letras = re.sub(r"[^a-zà-ÿ]", "", low)
    if re.search(r"(r|l|z|x|i|u|is|us|im|um|ins|uns)$", letras):
        return g[-1][0]          # aguda: "falar", "papel", "aqui"
    return g[-2][0]              # grave (o normal em PT): "nata", "bocadinho"


# ----------------------------------------------------------------------------
# Prosódia com Parselmouth (Praat)
# ----------------------------------------------------------------------------
def curvas(wav_path):
    """Lê o áudio e devolve as curvas de volume (dB) e de tom (Hz), a cada 10 ms."""
    import parselmouth
    snd = parselmouth.Sound(wav_path)
    if snd.n_channels > 1:
        snd = snd.convert_to_mono()
    inten = snd.to_intensity(minimum_pitch=75, time_step=0.01)
    pitch = snd.to_pitch_ac(time_step=0.01, pitch_floor=70, pitch_ceiling=600)
    t_ag, ag = curva_agudos(np.asarray(snd.values[0], dtype=np.float64), float(snd.sampling_frequency))
    try:  # harmonia (HNR, dB): voz cheia ~10–20 dB; sopro/sussurro perto de 0 ou negativo; silêncio = -200
        harm = snd.to_harmonicity_cc(time_step=0.01, minimum_pitch=75)
        hnr = {"t_hnr": np.asarray(harm.xs()), "hnr": np.asarray(harm.values[0])}
    except Exception:
        hnr = {}
    return {**hnr,
        "t_db": np.asarray(inten.xs()), "db": np.asarray(inten.values[0]),
        "t_hz": np.asarray(pitch.xs()), "hz": np.asarray(pitch.selected_array["frequency"]),
        "t_ag": t_ag, "ag": ag,
        "duracao": float(snd.duration),
    }


def curva_agudos(x, sr, passo=0.01, janela=0.04):
    """Energia 1–5 kHz face a 0,05–1 kHz, em dB, a cada 10 ms ("alpha ratio").
    Mede o esforço da voz pelo timbre: não muda se a gravação estiver mais alta ou mais baixa."""
    n, h = int(janela * sr), int(passo * sr)
    if len(x) < n:
        return np.array([0.0]), np.array([np.nan])
    idx = np.arange(0, len(x) - n + 1, h)
    win = np.hanning(n)
    f = np.fft.rfftfreq(n, 1 / sr)
    baixo = (f >= 50) & (f < 1000)
    alto = (f >= 1000) & (f < min(5000, sr / 2))
    out = np.empty(len(idx))
    for k in range(0, len(idx), 2000):  # aos bocados, para não gastar memória
        bl = idx[k:k + 2000]
        fr = np.stack([x[i:i + n] for i in bl]) * win
        p = np.abs(np.fft.rfft(fr, axis=1)) ** 2
        out[k:k + len(bl)] = 10 * np.log10((p[:, alto].sum(1) + 1e-12) / (p[:, baixo].sum(1) + 1e-12))
    return (idx + n / 2) / sr, out


def _janela(t, v, a, b):
    m = (t >= a) & (t <= b)
    if not m.any():  # palavra curtíssima: usa o ponto mais próximo
        m = np.zeros_like(t, dtype=bool)
        m[int(np.argmin(np.abs(t - (a + b) / 2)))] = True
    return v[m]


def medir_palavra(c, a, b):
    db = _janela(c["t_db"], c["db"], a, b)
    db = db[np.isfinite(db)]
    hz = _janela(c["t_hz"], c["hz"], a, b)
    hz = hz[hz > 0]
    vol = float(10 * np.log10(np.mean(10 ** (db / 10)))) if db.size else None
    pico = float(np.max(db)) if db.size else None
    tom = float(np.median(hz)) if hz.size else None
    amp = float(12 * np.log2(np.max(hz) / np.min(hz))) if hz.size > 2 else 0.0
    agudos = None
    if "ag" in c:
        m_ag = (c["t_ag"] >= a) & (c["t_ag"] <= b)
        if m_ag.any():
            ta, ag = c["t_ag"][m_ag], c["ag"][m_ag]
            # só nas vogais (onde há tom): as consoantes como "s", "sh", "t" enganam os agudos
            vozeado = np.interp(ta, c["t_hz"], (c["hz"] > 0).astype(float)) > 0.5
            dbi = np.interp(ta, c["t_db"], np.nan_to_num(c["db"], nan=-99))
            ok = np.isfinite(ag) & vozeado & (dbi >= np.max(dbi) - 12)
            if ok.any():
                agudos = float(np.median(ag[ok]))
    # sopro (8 dez): na parte da palavra onde há som (até 20 dB abaixo do pico), quanto é dito sem tom e com pouca harmonia
    vozeado, hnr_db = None, None
    tdb = c["t_db"][(c["t_db"] >= a) & (c["t_db"] <= b)]
    if tdb.size and db.size:
        dbi = np.interp(tdb, c["t_db"], np.nan_to_num(c["db"], nan=-99))
        ativo = dbi >= np.max(dbi) - 20
        if ativo.any():
            vz = np.interp(tdb[ativo], c["t_hz"], (c["hz"] > 0).astype(float)) > 0.5
            vozeado = float(vz.mean())
            if "hnr" in c:
                h = np.interp(tdb[ativo], c["t_hnr"], c["hnr"])
                h = h[h > -100]
                hnr_db = float(np.median(h)) if h.size else None
    return {"volume_db": vol, "pico_db": pico, "tom_hz": tom, "variacao_tom_st": amp, "agudos_db": agudos,
            "vozeado": vozeado, "hnr_db": hnr_db}


# ----------------------------------------------------------------------------
# Palavras: limpar e completar tempos
# ----------------------------------------------------------------------------
def palavras_de_whisperx(resultado):
    """Converte o resultado do WhisperX (já com vozes, se houver) numa lista simples."""
    out = []
    for seg in resultado.get("segments", []):
        for w in seg.get("words", []):
            txt = (w.get("word") or "").strip()
            if not txt:
                continue
            out.append({
                "texto": txt,
                "inicio": w.get("start"),
                "fim": w.get("end"),
                "confianca": w.get("score"),
                "voz_orig": w.get("speaker") or seg.get("speaker"),
            })
    _completar_tempos(out)
    _limitar_duracoes(out)
    return out


def _limitar_duracoes(ws, af=AFINACAO):
    """Corta palavras esticadas pelo alinhamento (medir o som de outra pessoa dá intensidade errada)."""
    for w in ws:
        letras = sum(ch.isalnum() for ch in w["texto"])
        mx = min(af.get("palavra_s_max", 2.0), max(af.get("palavra_s_min", 0.9),
                 af.get("palavra_s_base", 0.35) + af.get("palavra_s_por_letra", 0.11) * letras))
        if w["fim"] - w["inicio"] > mx:
            w["fim_alinhado"] = w["fim"]
            w["fim"] = round(w["inicio"] + mx, 3)


def _completar_tempos(ws):
    """Algumas palavras (números, siglas) vêm sem tempos: distribui-as entre as vizinhas."""
    n = len(ws)
    i = 0
    while i < n:
        if ws[i]["inicio"] is not None and ws[i]["fim"] is not None:
            i += 1
            continue
        j = i
        while j < n and (ws[j]["inicio"] is None or ws[j]["fim"] is None):
            j += 1
        a = ws[i - 1]["fim"] if i > 0 else (ws[j]["inicio"] - 0.3 * (j - i) if j < n else 0.0)
        b = ws[j]["inicio"] if j < n else a + 0.3 * (j - i)
        a = max(0.0, a)
        passo = max(0.05, (b - a) / (j - i))
        for k in range(i, j):
            ws[k]["inicio"] = round(a + passo * (k - i), 3)
            ws[k]["fim"] = round(a + passo * (k - i + 1), 3)
            ws[k]["sem_tempo"] = True
        i = j


def nomear_vozes(ws, n_vozes=None):
    """SPEAKER_00, SPEAKER_01… -> A, B, C pela ordem em que falam pela primeira vez."""
    nomes, mapa = "ABCDEFGH", {}
    # a ordem conta a partir da 1.ª vez que a voz diz 3 palavras seguidas: uma ou duas palavras
    # soltas mal atribuídas no início (Hereditary: "You okay," do Peter caiu no pai) não mudam as letras
    primeira, run_v, run_i = {}, None, 0
    for i, w in enumerate(ws):
        o = w.get("voz_orig")
        run_v, run_i = (run_v, run_i) if o == run_v else (o, i)
        if o is not None and o not in primeira and i - run_i + 1 >= 3:
            primeira[o] = run_i
    for i, w in enumerate(ws):
        o = w.get("voz_orig")
        if o is not None and o not in primeira:
            primeira[o] = len(ws) + i
    for o in sorted(primeira, key=primeira.get):
        mapa[o] = nomes[len(mapa)] if len(mapa) < len(nomes) else "?"
    ultimo = None
    for w in ws:
        o = w.get("voz_orig")
        if o is None:          # palavra sem voz atribuída: fica com a voz anterior
            w["voz"] = ultimo or "A"
        else:
            w["voz"] = mapa[o]
        ultimo = w["voz"]
    return {v: k for k, v in mapa.items()}


def fundir_vozes(emb, n, semelhanca=0.0):
    """emb: {rótulo: vetor} (impressão digital de cada voz encontrada pelo pyannote).
    Junta as vozes mais parecidas até sobrarem n (e, se semelhanca > 0, também as que se parecem
    mais do que isso). Devolve ({rótulo: rótulo final}, [(a, b, semelhança)])."""
    grupos = {k: [k] for k in emb}
    vec = {k: np.asarray(v, dtype=float) for k, v in emb.items() if v is not None}
    juncoes = []

    def cos(a, b):
        va = np.mean([vec[x] for x in grupos[a] if x in vec], axis=0)
        vb = np.mean([vec[x] for x in grupos[b] if x in vec], axis=0)
        d = np.linalg.norm(va) * np.linalg.norm(vb)
        return float(va @ vb / d) if d else -1.0

    while len(grupos) > 1:
        ks = [k for k in grupos if any(x in vec for x in grupos[k])]
        pares = [(cos(a, b), a, b) for i, a in enumerate(ks) for b in ks[i + 1:]]
        if not pares:
            break
        sim, a, b = max(pares)
        if len(grupos) <= max(1, n or 1) and not (semelhanca and sim >= semelhanca):
            break
        # fica o rótulo da voz que fala mais cedo (ordem dos rótulos do pyannote)
        a, b = sorted([a, b])
        grupos[a] += grupos.pop(b)
        juncoes.append((b, a, round(sim, 3)))
    mapa = {x: k for k, xs in grupos.items() for x in xs}
    return mapa, juncoes


def vozes_das_palavras(ws, trocos, mapa=None):
    """trocos: [(inicio, fim, rótulo)] da separação de vozes (de preferência a 'exclusiva': uma pessoa de cada vez).
    Cada palavra fica com a voz que mais se sobrepõe a ela; sem sobreposição, a do troço mais próximo."""
    mapa = mapa or {}
    tr = sorted((a, b, mapa.get(l, l)) for a, b, l in trocos)
    if not tr:
        return ws
    meios = np.array([(a + b) / 2 for a, b, _ in tr])
    for w in ws:
        a, b = w["inicio"], max(w["fim"], w["inicio"] + 0.01)
        sob = {}
        for ta, tb, l in tr:
            if ta >= b:
                break
            x = min(b, tb) - max(a, ta)
            if x > 0:
                sob[l] = sob.get(l, 0.0) + x
        w["voz_orig"] = max(sob, key=sob.get) if sob else tr[int(np.argmin(np.abs(meios - (a + b) / 2)))][2]
    return ws


def suavizar_vozes(ws, af=AFINACAO, chave="voz_orig"):
    """Trocas de voz muito curtas e coladas às palavras vizinhas (sem pausa) são quase sempre erro do
    separador de vozes: a palavra volta à voz de quem estava a falar. Uma resposta curta ("Yeah.") com
    pausa à volta é mantida. Devolve quantas palavras mudaram."""
    mudou = 0
    for _ in range(len(ws) + 1):
        runs = []
        for i, w in enumerate(ws):
            if runs and runs[-1][2] == w.get(chave):
                runs[-1][1] = i
            else:
                runs.append([i, i, w.get(chave)])
        alterou = False
        for r, (i, j, v) in enumerate(runs):
            n, dur = j - i + 1, ws[j]["fim"] - ws[i]["inicio"]
            if v is None or n >= af["voz_troca_min_palavras"] or dur >= af["voz_troca_min_s"]:
                continue
            ant = runs[r - 1] if r > 0 else None
            seg = runs[r + 1] if r + 1 < len(runs) else None
            g_ant = ws[i]["inicio"] - ws[ant[1]]["fim"] if ant else 9.0
            g_seg = ws[seg[0]]["inicio"] - ws[j]["fim"] if seg else 9.0
            lim = af["voz_troca_pausa"]
            if ant and seg and ant[2] == seg[2] and g_ant < lim and g_seg < lim:
                nova = ant[2]
            elif min(g_ant, g_seg) < lim and max(g_ant, g_seg) < 2 * lim:
                nova = ant[2] if g_ant <= g_seg else seg[2]
            elif ant and not seg and g_ant < lim:
                nova = ant[2]
            elif seg and not ant and g_seg < lim:
                nova = seg[2]
            else:
                continue
            if nova is None or nova == v:
                continue
            for k in range(i, j + 1):
                ws[k].setdefault("voz_separador", v)
                ws[k][chave] = nova
                mudou += 1
            alterou = True
            break  # recomeça com os troços atualizados
        if not alterou:
            break
    return mudou


_FIM_FRASE = re.compile(r"[.?!…—-][\"'”’»)]*$")


def frases_inteiras(ws, af=AFINACAO, chave="voz_orig"):
    """Uma frase do texto (de ponto a ponto) é quase sempre dita por uma só pessoa. Quando o separador
    de vozes a parte entre vozes e a parte que não é da voz principal é curta (ex.: "…on your mind? It |
    just seems like…" ou "This is me | being | reasonable."), essa parte passa para a voz principal da
    frase (a que fala mais tempo nela). Devolve quantas palavras mudaram."""
    mx = af.get("voz_frase_max_palavras", 3)
    mudou, ini = 0, 0
    for i, w in enumerate(ws):
        if not (_FIM_FRASE.search(w["texto"]) or i == len(ws) - 1):
            continue
        fr = ws[ini:i + 1]
        ini = i + 1
        vozes = [x.get(chave) for x in fr]
        if None in vozes or len(set(vozes)) < 2:
            continue
        # voz principal = a que diz mais palavras (a duração só desempata: uma palavra esticada engana)
        cnt, dur = {}, {}
        for x in fr:
            cnt[x[chave]] = cnt.get(x[chave], 0) + 1
            dur[x[chave]] = dur.get(x[chave], 0.0) + (x["fim"] - x["inicio"])
        principal = max(cnt, key=lambda v: (cnt[v], dur[v]))
        outras = [x for x in fr if x[chave] != principal]
        if len(outras) > mx or len(outras) > len(fr) - len(outras):
            continue
        for x in outras:
            x.setdefault("voz_separador", x[chave])
            x[chave] = principal
            mudou += 1
    return mudou


# ----------------------------------------------------------------------------
# Frases
# ----------------------------------------------------------------------------
def pausas_tipicas(ws, af=AFINACAO):
    """Pausa que abre frase nova, por voz: proporcional à pausa típica entre palavras dessa voz
    (quem fala aos solavancos precisa de uma pausa maior para começar frase nova)."""
    gaps = {}
    for a, b in zip(ws, ws[1:]):
        if a["voz"] == b["voz"]:
            g = b["inicio"] - a["fim"]
            if 0 <= g < 1.0:
                gaps.setdefault(a["voz"], []).append(g)
    out = {}
    for v in {w["voz"] for w in ws}:
        med = float(np.median(gaps[v])) if len(gaps.get(v, [])) >= 5 else 0.12
        out[v] = round(_clamp(af["pausa_frase_fator"] * med + 0.1, af["pausa_frase_min"], af["pausa_frase_max"]), 3)
    return out


def partir_frases(ws, af=AFINACAO):
    lim_v = pausas_tipicas(ws, af)
    frases, cur = [], []
    for i, w in enumerate(ws):
        if cur:
            ant = cur[-1]
            pausa = w["inicio"] - ant["fim"]
            # pausa dramática: a frase ainda não acabou (sem pontuação final e a palavra seguinte continua em minúscula)
            continua = (not _FIM_FRASE.search(ant["texto"]) and w["texto"][:1].islower())
            nova = (
                w["voz"] != ant["voz"]
                or (continua and pausa >= af.get("pausa_dramatica_max", 3.0))
                or (not continua and pausa >= lim_v.get(w["voz"], af["pausa_nova_frase"]) * (
                    af.get("pausa_funcional_fator", 1.0) if _limpa(ant["texto"]) in FUNCAO and not _FIM_FRASE.search(ant["texto"]) else 1.0))
                or (re.search(r"[.?!…]$", ant["texto"]) and pausa >= af["pausa_pontuacao"])
                or (not continua and len(cur) >= 3 and pausa >= af["reset_pausa"] and _reset_tom(ant, w) >= af["reset_tom_st"]
                    and _limpa(ant["texto"]) not in FUNCAO)
            )
            if nova:
                frases.append(cur)
                cur = []
        cur.append(w)
    if cur:
        frases.append(cur)
    # momentos de ênfase: ficam DENTRO da frase (a demo destaca-os no bloco); já não partem a fala
    # partir frases compridas: só numa vírgula ou numa pausa real; os dois lados ficam com 2+ palavras
    out = []
    mx, tol = af["max_palavras_frase"], af.get("max_palavras_tolerancia", 0)
    for f in frases:
        while len(f) > mx and len(f) >= 4:
            cands = []
            for k in range(2, min(len(f) - 2, mx + tol) + 1):
                virg = bool(re.search(r"[,;:]$", f[k - 1]["texto"]))
                ponto = bool(_FIM_FRASE.search(f[k - 1]["texto"]))
                gap = f[k]["inicio"] - f[k - 1]["fim"]
                boa = virg or ponto or gap >= af.get("corte_pausa_min", 0.2)
                sc = (3.0 if ponto else 1.5 if virg else 0.0) + min(2.0, gap / 0.2) + 0.04 * max(0.0, _reset_tom(f[k - 1], f[k])) - 0.08 * abs(k - mx)
                if _limpa(f[k - 1]["texto"]) in FUNCAO:
                    sc -= 1.0  # não deixar "for a" / "de uma" pendurado no fim da linha
                cands.append((boa, sc, k))
            if not cands:
                break
            boas = [c for c in cands if c[0]]
            if not boas and len(f) <= mx + tol:
                break  # sem sítio natural para cortar: fica inteira
            corte = max(boas or cands, key=lambda c: c[1])[2]
            out.append(f[:corte])
            f = f[corte:]
        out.append(f)
    return _juntar_orfas(out, lim_v, af)


def _juntar_orfas(frases, lim_v, af=AFINACAO):
    """Uma palavra sozinha (que não é momento) junta-se à frase vizinha da mesma voz, se estiver colada a ela."""
    mx = af["max_palavras_frase"] + af.get("max_palavras_tolerancia", 0)
    out = []
    i = 0
    while i < len(frases):
        f = frases[i]
        if len(f) == 1 and not f[0].get("momento"):
            w = f[0]
            lim = lim_v.get(w["voz"], af["pausa_nova_frase"])
            ant = out[-1] if out else None
            seg = frases[i + 1] if i + 1 < len(frases) else None
            ok_ant = (ant and ant[-1]["voz"] == w["voz"] and not any(x.get("momento") for x in ant)
                      and w["inicio"] - ant[-1]["fim"] < lim and len(ant) < mx
                      and not re.search(r"[.?!…]$", ant[-1]["texto"]))
            ok_seg = (seg and seg[0]["voz"] == w["voz"] and not any(x.get("momento") for x in seg)
                      and seg[0]["inicio"] - w["fim"] < lim and len(seg) < mx
                      and not re.search(r"[.?!…]$", w["texto"]))
            if ok_ant and ok_seg:
                ok_seg = (seg[0]["inicio"] - w["fim"]) < (w["inicio"] - ant[-1]["fim"])
                ok_ant = not ok_seg
            if ok_ant:
                ant.append(w)
                i += 1
                continue
            if ok_seg:
                frases[i + 1] = [w] + seg
                i += 1
                continue
        out.append(f)
        i += 1
    return out


def _reset_tom(a, b):
    """Quanto o tom sobe (semitons) do fim de uma palavra para o início da seguinte."""
    ta, tb = (a.get("medidas") or {}).get("tom_hz"), (b.get("medidas") or {}).get("tom_hz")
    if not ta or not tb:
        return 0.0
    return 12 * math.log2(tb / ta)


def _partir_momentos(f, af=AFINACAO):
    """Separa as palavras marcadas como momento (as seguidas ficam juntas) do resto da frase."""
    if len(f) < af["momento_min_palavras"] or not any(w.get("momento") for w in f):
        return [f]
    partes, cur, modo = [], [], None
    for w in f:
        m = bool(w.get("momento"))
        if cur and m != modo:
            partes.append(cur)
            cur = []
        cur.append(w)
        modo = m
    if cur:
        partes.append(cur)
    return partes


# palavras de função: nunca são momento sozinhas
FUNCAO = set("""a an the and or but so of to in on at for by with from as is am are was were be been it its i me my you your he him his she her we us our they them their this that these those
do does did not no yes yeah oh just um uh well then there here what who how why when where if
o os as um uma uns umas e ou mas de do da dos das em no na nos nas por para com que se é sou és são foi era eu tu ele ela nós vós eles elas me te lhe nos vos lhes meu minha teu tua seu sua isto isso aquilo
não sim já só lá cá aí aqui ali então pois ah oh hum
i'll i'm i've i'd you'll you're you've you'd we'll we're we've they'll they're they've it's that's there's he's she's let's""".split())


def _limpa(txt):
    return re.sub(r"[^\wÀ-ÿ'-]", "", txt.lower())


def destacar(ws, vozes, med_dps, af=AFINACAO):
    """Destaque de cada palavra face às vizinhas da mesma voz: mais forte, mais aguda, mais longa, isolada por micro-pausas.
    Momento = destaque alto, palavra com conteúdo, entre as mais destacadas do vídeo e espaçada no tempo."""
    ib = lambda x: x["medidas"].get("intensidade_bruta", x["intensidade"])
    cand = []
    for i, w in enumerate(ws):
        w["momento"] = False
        viz = [ws[j] for j in range(max(0, i - 3), min(len(ws), i + 4)) if j != i and ws[j]["voz"] == w["voz"]]
        if not viz:
            w["destaque"] = 0.0
            continue
        m = w["medidas"]
        d_int = ib(w) - float(np.mean([ib(x) for x in viz]))
        tons = [x["medidas"]["tom_hz"] for x in viz if x["medidas"]["tom_hz"]]
        d_st = _semitons(m["tom_hz"], float(np.median(tons))) if (m["tom_hz"] and tons) else 0.0
        n = m["silabas"] or 1
        alongado = ((w["fim"] - w["inicio"]) / n) / med_dps if med_dps else 1.0
        pausas = []
        if i > 0 and ws[i - 1]["voz"] == w["voz"]:
            pausas.append(w["inicio"] - ws[i - 1]["fim"])
        if i + 1 < len(ws) and ws[i + 1]["voz"] == w["voz"]:
            pausas.append(ws[i + 1]["inicio"] - w["fim"])
        micro = any(af["micro_pausa"] <= p < af["pausa_nova_frase"] for p in pausas)
        # a última palavra antes de uma pausa grande alonga-se naturalmente: conta menos
        fim_de_frase = i + 1 >= len(ws) or ws[i + 1]["inicio"] - w["fim"] >= af["pausa_nova_frase"] or ws[i + 1]["voz"] != w["voz"]
        sc = (max(0.0, d_int) / 0.2 + max(0.0, d_st) / 6
              + max(0.0, alongado - 1.3) * (0.3 if fim_de_frase else 0.8) + (0.3 if micro else 0.0))
        conteudo = silabas(w["texto"]) > 0 and _limpa(w["texto"]) not in FUNCAO
        w["momento_tipo"] = None
        # pausa dramática: a voz pára a meio de uma frase que ainda não acabou e retoma sem subir a força ("This is me … being … reasonable.")
        g_ant0 = (w["inicio"] - ws[i - 1]["fim"]) if (i > 0 and ws[i - 1]["voz"] == w["voz"]) else 0.0
        dramatica = (conteudo and g_ant0 >= af.get("pausa_dramatica_min", 0.6) and g_ant0 < af.get("pausa_dramatica_max", 3.0)
                     and not _FIM_FRASE.search(ws[i - 1]["texto"]) and d_int <= af.get("pausa_dramatica_subida", 0.08)
                     and ib(w) < af["momento_int_min"])  # gritado depois da pausa ("positions, NOW!") não é calmo
        if dramatica:
            sc = max(sc, af["momento_limiar"] + 0.5 + min(1.0, g_ant0 / 2))
            w["_tipo"] = "calmo"; w["_dram"] = True
            cand.append(w)
        # momento FORTE: só alongar não chega, tem de ser também mais forte ou mais aguda do que as vizinhas
        elif (sc >= af["momento_limiar"] and (d_int > 0.05 or d_st > 1.5) and ib(w) >= af["momento_int_min"] and conteudo):
            w["_tipo"] = "forte"
            cand.append(w)
        # momento CALMO: dito baixo, mas suspenso (pausas dos dois lados), esticado ou num tom que salta
        elif ib(w) < af["momento_calmo_int_max"] and conteudo:
            g_ant = w["inicio"] - ws[i - 1]["fim"] if i > 0 else 9.0
            g_dep = ws[i + 1]["inicio"] - w["fim"] if i + 1 < len(ws) else 9.0
            suspensa = min(g_ant, g_dep) >= af["momento_calmo_pausa"]
            sc_c = (max(0.0, alongado - 1.3) * 0.8 + (0.6 if suspensa else 0.0) + max(0.0, d_st) / 6
                    + max(0.0, -d_int) / 0.3)
            if sc_c >= af["momento_limiar"] and (suspensa or alongado >= 1.6 or d_st > 2.0):
                sc = max(sc, sc_c)
                w["_tipo"] = "calmo"
                cand.append(w)
        w["destaque"] = round(sc, 2)
    # raridade: só o topo do vídeo, e espaçados no tempo
    if cand:
        lim = float(np.percentile([w["destaque"] for w in ws], 100 - af["momento_pct"]))
        aceites = []
        for w in sorted(cand, key=lambda x: -x["destaque"]):
            # sem quotas a forçar momentos: a pausa dramática é prova suficiente; os outros têm de estar no topo do vídeo
            if w["destaque"] < lim and not w.get("_dram"):
                continue
            if any(a["voz"] == w["voz"] and abs(a["inicio"] - w["inicio"]) < af["momento_intervalo_s"] for a in aceites):
                continue
            w["momento"] = True
            w["momento_tipo"] = w["_tipo"]
            aceites.append(w)
    # o momento pode ter até 3 palavras seguidas: vizinhas coladas (mesma voz, sem pausa longa) também muito destacadas
    idx = {id(w): i for i, w in enumerate(ws)}
    for a in aceites:
        i = idx[id(a)]; grupo = [i]
        for passo in (-1, 1):
            j = i + passo
            while len(grupo) < af.get("momento_max_palavras", 3) and 0 <= j < len(ws):
                v, u = ws[j], ws[j - passo]
                gap = (u["inicio"] - v["fim"]) if passo < 0 else (v["inicio"] - u["fim"])
                if (v["voz"] != a["voz"] or v.get("momento") or gap >= af["pausa_nova_frase"]
                        or v.get("destaque", 0) < af.get("momento_vizinha_fator", 0.7) * af["momento_limiar"]):
                    break
                grupo.append(j); j += passo
        grupo.sort()
        # o grupo não começa nem acaba numa palavra funcional ("The full might" -> "full might")
        while len(grupo) > 1 and _limpa(ws[grupo[0]]["texto"]) in FUNCAO: grupo.pop(0)
        while len(grupo) > 1 and _limpa(ws[grupo[-1]]["texto"]) in FUNCAO: grupo.pop()
        for j in grupo:
            ws[j]["momento"] = True; ws[j]["momento_tipo"] = a["momento_tipo"]
    for w in ws:
        w.pop("_tipo", None); w.pop("_dram", None)


# ----------------------------------------------------------------------------
# Juntar tudo
# ----------------------------------------------------------------------------
def _clamp(x, a=0.0, b=1.0):
    return max(a, min(b, x))


def _pct(vals, p):
    vals = [v for v in vals if v is not None]
    return float(np.percentile(vals, p)) if vals else None


def _norm(x, lo, hi, span_min):
    if x is None or lo is None or hi is None:
        return None
    return _clamp((x - lo) / max(span_min, hi - lo))


def _media_pesada(partes):
    """média das partes que existem (as que faltam não puxam o valor para 0)"""
    ok = [(v, p) for v, p in partes if v is not None and p > 0]
    return sum(v * p for v, p in ok) / sum(p for _, p in ok) if ok else 0.3


def calcular_intensidade(ws, af=AFINACAO):
    """Intensidade 0–1 de cada palavra a partir das medidas já guardadas (não precisa do áudio).
    Volume: metade comparado com o vídeo inteiro, metade com a própria voz.
    Agudos: em parte absoluto (um vídeo só de gritos fica todo forte), em parte relativo ao vídeo.
    Tom: comparado com o tom normal da própria voz (homens e mulheres não se comparam).
    Devolve as referências por voz."""
    todas = [w["medidas"] for w in ws]
    vid = {"volume_db_p5": _pct([m.get("volume_db") for m in todas], 5),
           "volume_db_p95": _pct([m.get("volume_db") for m in todas], 95),
           "agudos_db_p5": _pct([m.get("agudos_db") for m in todas], 5),
           "agudos_db_p95": _pct([m.get("agudos_db") for m in todas], 95)}
    vozes = {}
    for v in sorted({w["voz"] for w in ws}):
        mv = [w["medidas"] for w in ws if w["voz"] == v]
        vozes[v] = {
            "id": v,
            "volume_db_p5": _pct([m.get("volume_db") for m in mv], 5),
            "volume_db_p95": _pct([m.get("volume_db") for m in mv], 95),
            "tom_hz_mediana": _pct([m.get("tom_hz") for m in mv], 50),
            "agudos_db_mediana": _pct([m.get("agudos_db") for m in mv], 50),
        }
    pv = af["peso_video"]
    pa = af["peso_agudos_absoluto"]
    for w in ws:
        m, ref = w["medidas"], vozes[w["voz"]]
        vv = _norm(m.get("volume_db"), ref["volume_db_p5"], ref["volume_db_p95"], 3.0)
        vc = _norm(m.get("volume_db"), vid["volume_db_p5"], vid["volume_db_p95"], 3.0)
        vol = None if vv is None else (1 - pv) * vv + pv * vc
        ag = m.get("agudos_db")
        if ag is not None:
            a_abs = _clamp((ag - af["agudos_calmo_db"]) / (af["agudos_grito_db"] - af["agudos_calmo_db"]))
            a_vid = _norm(ag, vid["agudos_db_p5"], vid["agudos_db_p95"], 4.0)
            agu = pa * a_abs + (1 - pa) * (a_vid if a_vid is not None else a_abs)
        else:
            agu = None
        tom = None
        if m.get("tom_hz") and ref["tom_hz_mediana"]:
            st = _semitons(m["tom_hz"], ref["tom_hz_mediana"])
            tom = _clamp(st / af["tom_max_semitons"] * 0.5 + 0.5)
        w["_bruta"] = _clamp(_media_pesada(
            [(vol, af["peso_volume"]), (agu, af["peso_agudos"]), (tom, af["peso_tom"])]))
        m["partes_intensidade"] = {"volume": None if vol is None else round(vol, 2),
                                   "agudos": None if agu is None else round(agu, 2),
                                   "tom": None if tom is None else round(tom, 2)}
    # suavizar: cada palavra puxa um pouco para a mediana das vizinhas da mesma voz (±2)
    k = af.get("suavizar", 0.0)
    for i, w in enumerate(ws):
        viz = [ws[j]["_bruta"] for j in range(max(0, i - 2), min(len(ws), i + 3)) if ws[j]["voz"] == w["voz"]]
        w["intensidade"] = round((1 - k) * w["_bruta"] + k * float(np.median(viz)), 2)
        w["medidas"]["intensidade_bruta"] = round(w["_bruta"], 2)
    for w in ws:
        w.pop("_bruta", None)
    vozes["_video"] = {"id": "vídeo inteiro", **vid}
    return vozes


def _semitons(hz, ref):
    """Semitons face ao tom normal; saltos de oitava do detetor de tom (±12) são corrigidos."""
    st = 12 * math.log2(hz / ref)
    while st > 9:
        st -= 12
    while st < -9:
        st += 12
    return st


def sopro(m):
    """0–1: quanto a palavra é dita em sopro (sem tom, pouca harmonia). None se não houver medidas."""
    vz, h = m.get("vozeado"), m.get("hnr_db")
    if vz is None:
        return None
    s_h = _clamp((12.0 - h) / 12.0) if h is not None else 1.0  # HNR 12 dB ou mais = voz cheia; 0 dB ou menos = sopro
    return round(0.6 * (1 - vz) + 0.4 * s_h, 2)


def propor_sussurros(dados, af=None, refazer=False):
    """Propõe sussurros: palavra com muito sopro E bem abaixo do volume habitual da sua voz.
    Escreve "sussurro" (true/false) na frase e nas palavras sussurradas. Não mexe no que já foi
    corrigido à mão (frase que já tem o campo), a não ser com refazer=True."""
    af = {**AFINACAO, **(dados.get("afinacao") or {}), **(af or {})}
    vols = {}
    for f in dados["frases"]:
        for p in f["palavras"]:
            v = (p.get("medidas") or {}).get("volume_db")
            if v is not None:
                vols.setdefault(f["voz"], []).append(v)
    med = {k: float(np.median(v)) for k, v in vols.items()}
    # 28 dez: uma voz com poucas palavras (muitas vezes uma frase atribuída à voz errada) não tem volume habitual fiável:
    # compara-se com o volume habitual da cena inteira
    todas = [x for v in vols.values() for x in v]
    for k, v in vols.items():
        if len(v) < 10 and todas:
            med[k] = float(np.median(todas))
    for f in dados["frases"]:
        if "sussurro" in f and not refazer:
            continue
        n = 0
        for p in f["palavras"]:
            m = p.get("medidas") or {}
            sp, v = sopro(m), m.get("volume_db")
            m["sopro"] = sp
            sim = (sp is not None and v is not None and f["voz"] in med
                   and sp >= af["sussurro_sopro_min"] and med[f["voz"]] - v >= af["sussurro_db_abaixo"])
            if sim:
                p["sussurro"] = True; n += 1
            else:
                p.pop("sussurro", None)
        f["sussurro"] = bool(f["palavras"]) and n / len(f["palavras"]) >= af["sussurro_frase_pct"]
        if not f["sussurro"]:  # 17 dez: palavras soltas "sem tom" (fricativas, palavras curtas) não são sussurro; só a frase conta
            for p in f["palavras"]:
                p.pop("sussurro", None)
    return dados


def recalcular(dados, af=None):
    """Depois de corrigires as vozes no .json (campo "voz" de cada frase), recalcula a intensidade
    com as vozes certas. Não precisa do áudio: usa as medidas guardadas."""
    af = {**AFINACAO, **(dados.get("afinacao") or {}), **(af or {})}
    ws = []
    for f in dados["frases"]:
        for p in f["palavras"]:
            p["voz"] = f["voz"]
            p.setdefault("medidas", {})
            ws.append(p)
    vozes = calcular_intensidade(ws, af)
    for p in ws:
        p.pop("voz", None)
    dados["vozes"] = list(vozes.values())
    dados["afinacao"] = af
    modo_de_falar(dados, af)
    propor_sussurros(dados, af)  # só nas frases ainda sem "sussurro" (as corrigidas à mão ficam)
    if dados.get("onda"):  # vozes corrigidas: quem fala em cada amostra da onda também muda
        _onda_vozes(dados["onda"], dados["frases"], af)
    return dados


def diagnostico(dados, de=0.0, ate=None):
    """Tabela por palavra: volume, agudos, tom e a intensidade final, para ver porque é que uma palavra ficou grande ou pequena."""
    refs = {v["id"]: v for v in dados.get("vozes", [])}
    linhas = [f'{"tempo":>6}  voz  {"palavra":<16}{"dB":>6}{"agudos":>8}{"tom st":>8}   vol  agu  tom  → INT']
    for f in dados["frases"]:
        for p in f["palavras"]:
            if p["inicio"] < de or (ate is not None and p["inicio"] > ate):
                continue
            m = p.get("medidas", {})
            pt = m.get("partes_intensidade", {})
            med = (refs.get(f["voz"]) or {}).get("tom_hz_mediana")
            st = _semitons(m["tom_hz"], med) if m.get("tom_hz") and med else None
            fmt = lambda x, w=6, d=1: (f"{x:{w}.{d}f}" if x is not None else " " * (w - 1) + "–")
            linhas.append(f'{p["inicio"]:6.2f}  {f["voz"]:<3}  {p["texto"][:15]:<16}{fmt(m.get("volume_db"))}{fmt(m.get("agudos_db"),8)}{fmt(st,8)}'
                          f'  {fmt(pt.get("volume"),4,2)} {fmt(pt.get("agudos"),4,2)} {fmt(pt.get("tom"),4,2)}  → {p["intensidade"]:.2f}')
    return "\n".join(linhas)


# ----------------------------------------------------------------------------
# Onda contínua (8 dez): volume, agudos e tom ao longo do tempo, com quem fala
# ----------------------------------------------------------------------------
def _media_janela(t, v, centros, meia, energia=False):
    """Média de v (ignora NaN) em janelas centradas em `centros`; energia=True faz a média em potência (dB)."""
    out = np.full(len(centros), np.nan)
    ok = np.isfinite(v)
    t, v = t[ok], v[ok]
    if not len(t):
        return out
    a = np.searchsorted(t, centros - meia, "left")
    b = np.searchsorted(t, centros + meia, "right")
    x = 10 ** (v / 10) if energia else v
    cs = np.concatenate([[0.0], np.cumsum(x)])
    n = b - a
    m = n > 0
    med = (cs[b[m]] - cs[a[m]]) / n[m]
    out[m] = 10 * np.log10(med) if energia else med
    return out


def _onda_vozes(onda, frases, af):
    """Quem fala em cada amostra (pelos tempos das palavras), tom face ao normal de cada voz e pausas.
    Corre outra vez em recalcular(), depois de corrigires as vozes."""
    passo, n = onda["passo"], onda["n"]
    voz = [None] * n
    mg = af.get("onda_margem", 0.06)
    pal = sorted(((p["inicio"], p["fim"], f["voz"]) for f in frases for p in f["palavras"] if not p.get("sem_tempo")), key=lambda x: x[0])
    for a, b, v in pal:
        for i in range(max(0, int((a - mg) / passo)), min(n, int(math.ceil((b + mg) / passo)))):
            voz[i] = v
    for a, b, v in pal:  # dentro da palavra ganha sempre quem a diz (as margens não roubam)
        for i in range(max(0, int(math.ceil(a / passo))), min(n, int(b / passo) + 1)):
            voz[i] = v
    onda["voz"] = voz
    # tom face ao tom normal de cada voz (semitons × 10), com a mesma correção de oitava das palavras
    meds = {}
    for v in set(x for x in voz if x):
        hz = [100 * 2 ** (onda["tom"][i] / 120) for i in range(n) if voz[i] == v and onda["tom"][i] is not None]
        if hz:
            meds[v] = float(np.median(hz))
    onda["tom_mediana_hz"] = {v: round(m, 1) for v, m in meds.items()}
    tv = []
    for i in range(n):
        st, v = onda["tom"][i], voz[i]
        tv.append(int(round(10 * _semitons(100 * 2 ** (st / 120), meds[v]))) if st is not None and v in meds else None)
    onda["tom_voz"] = tv
    # pausas a meio da fala de uma voz (barras em espera)
    # (só entre duas palavras seguidas da mesma voz: quando outra pessoa fala no meio, é uma troca, não uma pausa)
    pausas = []
    for (a0, b0, v0), (a1, b1, v1) in zip(pal, pal[1:]):
        g = a1 - b0
        if v0 == v1 and af.get("onda_pausa_min", 0.2) <= g <= af.get("onda_pausa_max", 3.0):
            pausas.append({"voz": v1, "inicio": round(b0, 3), "fim": round(a1, 3), "s": round(g, 2)})
    onda["pausas"] = pausas
    return onda


def onda_series(c, af=AFINACAO):
    """Passo 1 da onda: reamostra as curvas (10 ms) para af["onda_passo"]. Devolve valores em bruto
    (volume em dB, agudos em dB e tom em semitons face a 100 Hz; None = sem voz vozeada)."""
    passo = af.get("onda_passo", 0.025)
    n = int(math.ceil(c["duracao"] / passo))
    centros = (np.arange(n) + 0.5) * passo
    meia = max(passo / 2, 0.015)
    db = _media_janela(c["t_db"], np.asarray(c["db"], float), centros, meia, energia=True)
    vozeado = np.interp(centros, c["t_hz"], (c["hz"] > 0).astype(float)) > 0.5
    hz = np.where(c["hz"] > 0, c["hz"], np.nan)
    st = _media_janela(c["t_hz"], 12 * np.log2(hz / 100.0), centros, meia)
    ag = _media_janela(c["t_ag"], np.asarray(c["ag"], float), centros, max(meia, 0.02)) if "ag" in c else np.full(n, np.nan)
    r = lambda x, ok=True: round(float(x), 1) if (ok and np.isfinite(x)) else None
    return {"passo": passo, "n": n,
            "db": [r(x) for x in db],
            "agudos_db": [r(x, vozeado[i]) for i, x in enumerate(ag)],
            "tom_st": [r(x, vozeado[i]) for i, x in enumerate(st)]}


def onda(c, frases, af=AFINACAO, series=None):
    """Séries contínuas para a onda (uma amostra a cada af["onda_passo"] s):
    volume 0–100 (face à fala do vídeo), agudos 0–100 (âncoras calmo/grito, só onde há voz vozeada),
    tom em semitons × 10 face a 100 Hz, tom_voz face ao normal de quem fala, voz por amostra e pausas.
    series: o resultado de onda_series() (se já o tiveres; senão é calculado a partir de c)."""
    s = series or onda_series(c, af)
    n = s["n"]
    nan = lambda xs: np.array([np.nan if x is None else x for x in xs], float)
    db, ag, st = nan(s["db"]), nan(s["agudos_db"]), nan(s["tom_st"])
    o = {"versao": 1, "passo": s["passo"], "n": n}
    o["tom"] = [int(round(10 * x)) if np.isfinite(x) else None for x in st]
    _onda_vozes(o, frases, af)
    fala = np.array([v is not None for v in o["voz"]])
    ref = db[fala & np.isfinite(db)] if (fala & np.isfinite(db)).any() else db[np.isfinite(db)]
    lo, hi = (float(np.percentile(ref, 5)), float(np.percentile(ref, 99))) if len(ref) else (40.0, 80.0)
    hi = max(hi, lo + 6)
    vol = np.clip((np.nan_to_num(db, nan=lo - 20) - lo) / (hi - lo), 0, 1)
    o["volume"] = [int(round(100 * x)) for x in vol]
    a0, a1 = af["agudos_calmo_db"], af["agudos_grito_db"]
    ok_ag = np.isfinite(ag) & (np.nan_to_num(db, nan=-99) >= lo)
    o["agudos"] = [int(round(100 * _clamp((x - a0) / (a1 - a0)))) if ok_ag[i] else None for i, x in enumerate(ag)]
    o["escala"] = {"volume_db": [round(lo, 1), round(hi, 1)], "agudos_db": [a0, a1], "tom": "semitons x10 face a 100 Hz",
                   "tom_voz": "semitons x10 face ao tom normal da voz", "nota": "null = sem voz vozeada (pausa, consoante ou silêncio)"}
    ordem = ["versao", "passo", "n", "escala", "voz", "volume", "agudos", "tom", "tom_voz", "tom_mediana_hz", "pausas"]
    return {k: o[k] for k in ordem}


def construir(ws, c, emocoes=None, idioma="pt", origem=None, af=AFINACAO, tempos=None, emocao_fn=None, texto_fn=None):
    """
    ws: palavras (com voz), c: curvas()
    emocoes: lista por frase de dict {rotulo_en: prob}, ou
    emocao_fn(inicio, fim) -> {rotulo_en: prob}, chamada para cada frase.
    texto_fn(texto) -> {rotulo_en: prob} (opcional): emoção lida no texto da frase, misturada com a do som.
    devolve o dicionário do ficheiro de dados.
    """
    # 1) medidas por palavra
    for w in ws:
        w["medidas"] = medir_palavra(c, w["inicio"], w["fim"])
        w["medidas"]["silabas"] = silabas(w["texto"])

    # 2) e 3) intensidade 0–1 (esforço vocal, referência em duas camadas: vídeo + voz)
    vozes = calcular_intensidade(ws, af)

    # duração por sílaba (para detetar vogais prolongadas)
    dps = [(w["fim"] - w["inicio"]) / w["medidas"]["silabas"] for w in ws if w["medidas"]["silabas"]]
    med_dps = float(np.median(dps)) if dps else 0.2

    # vogal prolongada
    for w in ws:
        m = w["medidas"]
        n = m["silabas"]
        prol = -1
        if n:
            d = (w["fim"] - w["inicio"]) / n
            if d >= af["prolongar_s_por_silaba"] and d >= af["prolongar_vs_mediana"] * med_dps:
                prol = indice_tonica(w["texto"], idioma)
        w["prolongar"] = prol

    # 3b) destaque e momentos de ênfase
    destacar(ws, vozes, med_dps, af)

    # 4) frases
    grupos = partir_frases(ws, af)

    # 5) emoção: som (+ texto), depois as frases vizinhas da mesma voz (a emoção não salta a cada frase)
    brutos, brutos_txt = [], []
    for fi, g in enumerate(grupos):
        bruto = None
        if emocao_fn is not None:
            bruto = emocao_fn(g[0]["inicio"], g[-1]["fim"])
        elif emocoes and fi < len(emocoes):
            bruto = emocoes[fi]
        brutos.append(bruto)
        bt = None
        if texto_fn is not None:
            txt = " ".join(w["texto"] for w in g)
            if len(g) < 4 and fi > 0 and grupos[fi - 1][-1]["voz"] == g[0]["voz"] and g[0]["inicio"] - grupos[fi - 1][-1]["fim"] < 3.0:
                txt = " ".join(w["texto"] for w in grupos[fi - 1]) + " " + txt  # frase curta: lê com a anterior
            try:
                bt = texto_fn(txt)
            except Exception as e:  # o texto é um extra: se falhar, fica só o som
                bt = None
        brutos_txt.append(bt)
    p_fin, p_aud, p_txt = fundir_emocoes(grupos, brutos, brutos_txt, af)

    frases = []
    fim_ant = 0.0
    for fi, g in enumerate(grupos):
        fala = sum(w["fim"] - w["inicio"] for w in g)
        sil = sum(w["medidas"]["silabas"] for w in g)
        sps = sil / fala if fala > 0 else 0
        ritmo = _clamp((sps - af["ritmo_lento"]) / (af["ritmo_rapido"] - af["ritmo_lento"]))
        emo, conf, probs5, bruto = "neutro", None, None, brutos[fi]
        mistura = {"neutro": 1.0}
        if p_fin[fi]:
            emo, conf, probs5 = decidir_emocao(p_fin[fi], af["limiar_emocao"])
            mistura = mistura_emocoes(probs5, emo)
        frases.append({
            "voz": g[0]["voz"],
            "momento": all(w.get("momento") for w in g),
            "momento_tipo": (g[0].get("momento_tipo") if all(w.get("momento") for w in g) else None),
            "emocao": emo,
            "emocao_mistura": mistura,
            "ritmo": round(ritmo, 2),
            "inicio": round(g[0]["inicio"], 3),
            "fim": round(g[-1]["fim"], 3),
            "pausa_antes": round(max(0.0, g[0]["inicio"] - fim_ant), 3),
            "palavras": [{
                "texto": w["texto"],
                "inicio": round(w["inicio"], 3),
                "fim": round(w["fim"], 3),
                "intensidade": w["intensidade"],
                "prolongar": w["prolongar"],
                "momento": bool(w.get("momento")),
                **({"momento_tipo": w["momento_tipo"]} if w.get("momento") else {}),
                **({"sem_tempo": True} if w.get("sem_tempo") else {}),
                "medidas": {k: (round(v, 2) if isinstance(v, float) else v) for k, v in w["medidas"].items()}
                           | {"confianca_transcricao": (round(w["confianca"], 2) if w.get("confianca") is not None else None),
                              "destaque": w.get("destaque")},
            } for w in g],
            "medidas": {
                "silabas_por_s": round(sps, 2),
                "confianca_emocao": conf,
                "emocao_probabilidades": probs5,
                "emocao_som": p_aud[fi],
                "emocao_texto": p_txt[fi],
                "emotion2vec_bruto": bruto,
            },
        })
        fim_ant = g[-1]["fim"]

    dados = {
        "formato": FORMATO,
        "versao": VERSAO,
        "origem": {
            **(origem or {}),
            "idioma": idioma,
            "duracao": round(c["duracao"], 3),
            "criado": datetime.now(timezone.utc).isoformat(timespec="seconds"),
            "tempos_processamento_s": tempos or {},
        },
        "afinacao": af,
        "vozes": list(vozes.values()),
        "frases": frases,
    }
    modo_de_falar(dados, af)
    propor_sussurros(dados, af)
    try:
        dados["onda"] = onda(c, frases, af)
    except Exception as e:  # a onda é um extra: se falhar, o resto do ficheiro fica igual
        dados["origem"]["onda_erro"] = str(e)[:200]
    return dados


def _sd(xs):
    xs = [x for x in xs if x is not None]
    return float(np.std(xs)) if len(xs) >= 2 else None


def modo_de_falar(dados, af=None):
    """Perfil de cada voz pelo MODO de falar (nunca pelo timbre), para escolher Dito / Dito Serif.
    Mesmas contas da demo (v26):
      variação do tom = desvio, em semitons, à volta do tom habitual da própria voz
      variação da força = desvio da intensidade bruta das palavras
      expressividade absoluta = 0,55 × tom/5 st + 0,45 × força/0,35  (0–1)
      expressividade = absoluta + 0,6 × (absoluta − média das vozes do vídeo)
      estilo: > perfil_expressiva → expressiva (Dito Serif); < perfil_regular → regular; resto equilibrada
    Também: ritmo, pausas e 'legato' (fala ligada). Escreve em vozes[i]["modo"] e em frases[i]["medidas"]["modo"].
    Os limiares estão POR CALIBRAR: os valores medidos ficam todos no .json para isso."""
    af = {**AFINACAO, **(dados.get("afinacao") or {}), **(af or {})}
    V = {}
    for f in dados["frases"]:
        v = V.setdefault(f["voz"], {"tom": [], "forca": [], "ritmo": [], "sps": [], "fala": 0.0, "silencio": 0.0, "pausas": [], "n": 0})
        ws = f["palavras"]
        v["n"] += len(ws)
        v["ritmo"].append(f.get("ritmo"))
        v["sps"].append((f.get("medidas") or {}).get("silabas_por_s"))
        for w in ws:
            m = w.get("medidas") or {}
            if m.get("tom_hz"):
                v["tom"].append(m["tom_hz"])
            ib = m.get("intensidade_bruta")
            v["forca"].append(ib if ib is not None else w.get("intensidade"))
            v["fala"] += max(0.0, w["fim"] - w["inicio"])
        for a, b in zip(ws, ws[1:]):
            g = max(0.0, b["inicio"] - a["fim"])
            v["silencio"] += g
            v["pausas"].append(g)
    est = {}
    for k, v in V.items():
        med = float(np.median(v["tom"])) if v["tom"] else None
        sd_st = _sd([_semitons(h, med) for h in v["tom"]]) if med else None
        sd_f = _sd(v["forca"]) or 0.0
        x0 = (0.55 * _clamp(sd_st / 5) + 0.45 * _clamp(sd_f / 0.35)) if sd_st is not None else _clamp(sd_f / 0.35)
        tot = v["fala"] + v["silencio"]
        est[k] = {
            "variacao_tom_st": None if sd_st is None else round(sd_st, 2),
            "variacao_forca": round(sd_f, 3),
            "forca_media": round(float(np.mean([x for x in v["forca"] if x is not None])), 3) if v["forca"] else None,
            "ritmo_medio": round(float(np.mean([x for x in v["ritmo"] if x is not None])), 3) if v["ritmo"] else None,
            "silabas_por_s": round(float(np.median([x for x in v["sps"] if x])), 2) if any(v["sps"]) else None,
            "variacao_ritmo": None if _sd(v["ritmo"]) is None else round(_sd(v["ritmo"]), 3),
            "pausa_tipica_s": round(float(np.median(v["pausas"])), 3) if v["pausas"] else None,
            "legato": round(1 - _clamp(v["silencio"] / tot * 2.5), 3) if tot > 0 else None,
            "palavras": v["n"],
            "expressividade_absoluta": round(x0, 3),
        }
    ids = list(est)
    if ids:
        mx = float(np.mean([est[k]["expressividade_absoluta"] for k in ids]))
        refF = float(np.mean([est[k]["forca_media"] or 0 for k in ids]))
        refR = float(np.mean([est[k]["ritmo_medio"] or 0 for k in ids]))
        for k in ids:
            e = est[k]
            x = _clamp(e["expressividade_absoluta"] + 0.6 * (e["expressividade_absoluta"] - mx))
            e["expressividade"] = round(x, 3)
            e["estilo"] = "expressiva" if x > af["perfil_expressiva"] else "regular" if x < af["perfil_regular"] else "equilibrada"
            e["fonte"] = "Dito Serif" if e["estilo"] == "expressiva" else "Dito"
            e["forca_relativa"] = round(max(-1.0, min(1.0, ((e["forca_media"] or 0) - refF) / 0.15)), 2) if len(ids) > 1 else 0.0
            e["ritmo_relativo"] = round(max(-1.0, min(1.0, ((e["ritmo_medio"] or 0) - refR) / 0.25)), 2) if len(ids) > 1 else 0.0
            e["poucos_dados"] = e["palavras"] < 25  # com menos de ~25 palavras o perfil é pouco fiável
    for vz in dados.get("vozes", []):
        if vz.get("id") in est:
            vz["modo"] = est[vz["id"]]
    # por frase: o mesmo, mas só dessa frase (para ver como o modo de falar muda ao longo da cena)
    for f in dados["frases"]:
        ws = f["palavras"]
        ref = next((vz.get("tom_hz_mediana") for vz in dados.get("vozes", []) if vz.get("id") == f["voz"]), None)
        st = [_semitons(w["medidas"]["tom_hz"], ref) for w in ws if (w.get("medidas") or {}).get("tom_hz") and ref]
        fo = [(w.get("medidas") or {}).get("intensidade_bruta", w.get("intensidade")) for w in ws]
        dur = max(0.3, ws[-1]["fim"] - ws[0]["inicio"]) if ws else 0.3
        gaps = sum(max(0.0, b["inicio"] - a["fim"]) for a, b in zip(ws, ws[1:]))
        f.setdefault("medidas", {})["modo"] = {
            "variacao_tom_st": None if _sd(st) is None else round(_sd(st), 2),
            "variacao_forca": None if _sd(fo) is None else round(_sd(fo), 3),
            "legato": round(1 - _clamp(gaps / dur * 2.5), 3),
        }
    dados["afinacao"] = af
    return dados


def _p7(bruto):
    """{rótulo do modelo: prob} -> {7 emoções: prob} (soma 1)."""
    p = {e: 0.0 for e in EMOCOES}
    for lab, v in (bruto or {}).items():
        p[EMO_MAPA.get(str(lab).lower(), "neutro")] += float(v)
    tot = sum(p.values())
    return {k: v / tot for k, v in p.items()} if tot > 0 else None


def fundir_emocoes(grupos, brutos, brutos_txt, af=AFINACAO):
    """Para cada frase: som (1 - peso_texto) + texto (peso_texto); depois puxa para a média das frases
    vizinhas da mesma voz (peso emocao_contexto, mais forte quanto mais perto no tempo).
    Um modelo de texto sem a classe 'neutral' conta metade (senão empurrava tudo para fora do neutro).
    Devolve (final, som, texto), listas de {7 emoções: prob} ou None."""
    pa = [_p7(b) for b in brutos]
    pt = [_p7(b) for b in brutos_txt]
    base = []
    for a, t, bt in zip(pa, pt, brutos_txt):
        if a and t:
            k = af["emocao_peso_texto"] * (1.0 if "neutral" in {str(x).lower() for x in bt} else 0.5)
            base.append({e: (1 - k) * a[e] + k * t[e] for e in EMOCOES})
        else:
            base.append(a or t)
    meio = [(g[0]["inicio"] + g[-1]["fim"]) / 2 for g in grupos]
    cs, L = af["emocao_contexto"], af["emocao_contexto_s"]
    fin = []
    for i, g in enumerate(grupos):
        if not base[i]:
            fin.append(None)
            continue
        acc, peso = {e: 0.0 for e in EMOCOES}, 0.0
        for j, h in enumerate(grupos):
            if j == i or not base[j] or h[0]["voz"] != g[0]["voz"]:
                continue
            d = abs(meio[j] - meio[i])
            if d < L:
                wj = 1 - d / L
                peso += wj
                for e in EMOCOES:
                    acc[e] += wj * base[j][e]
        if peso > 0:
            k = cs * min(1.0, peso)
            fin.append({e: (1 - k) * base[i][e] + k * acc[e] / peso for e in EMOCOES})
        else:
            fin.append(dict(base[i]))
    r3 = lambda p: {k: round(v, 3) for k, v in p.items()} if p else None
    return [r3(p) for p in fin], [r3(p) for p in pa], [r3(p) for p in pt]


def decidir_emocao(p7, limiar=0.35):
    """{7 emoções: prob} -> (emoção, confiança, probabilidades). Abaixo do limiar fica neutro."""
    emo = max(p7, key=p7.get)
    if emo != "neutro" and p7[emo] < limiar:
        emo = "neutro"
    return emo, p7[emo], p7


def juntar_emocoes(bruto, limiar=0.35):
    """{rotulo_en: prob} (9 classes) -> (emoção, confiança, {7 emoções: prob})"""
    p5 = {e: 0.0 for e in EMOCOES}
    for lab, p in bruto.items():
        p5[EMO_MAPA.get(lab, "neutro")] += float(p)
    tot = sum(p5.values()) or 1.0
    p5 = {k: round(v / tot, 3) for k, v in p5.items()}
    emo = max(p5, key=p5.get)
    if emo != "neutro" and p5[emo] < limiar:
        emo = "neutro"
    return emo, p5[emo], p5


def mistura_emocoes(p, emo, minimo=0.15):
    """As duas emoções mais prováveis, normalizadas (soma 1), para a animação misturar as formas.
    A 2.ª só entra se tiver pelo menos `minimo` de probabilidade. Se a frase ficou "neutro" por falta
    de confiança, a emoção mais provável entra na mistura com o peso que tem (expressão discreta)."""
    if not p:
        return {emo: 1.0}
    ordem = sorted(p, key=p.get, reverse=True)
    if emo == "neutro" and ordem[0] != "neutro":
        a = round(min(p[ordem[0]], 0.5), 2)
        return {"neutro": round(1 - a, 2), ordem[0]: a}
    par = [e for e in ordem[:2] if p[e] >= minimo] or [emo]
    if emo not in par:
        par = [emo] + par[:1]
    tot = sum(p[e] for e in par) or 1.0
    m = {e: round(p[e] / tot, 2) for e in par}
    return dict(sorted(m.items(), key=lambda kv: -kv[1]))


def rotulo_emotion2vec(lab):
    """'生气/angry' -> 'angry'"""
    return lab.split("/")[-1].strip().lower()


def _norm_palavras(texto):
    t = unicodedata.normalize("NFC", texto.lower())
    return re.findall(r"[\wÀ-ÿ'-]+", t)


def exatidao_transcricao(referencia, dados):
    """Compara com o texto certo. Devolve (exatidão 0–1, nº de erros, nº de palavras certas)."""
    ref = _norm_palavras(referencia)
    hip = _norm_palavras(" ".join(w["texto"] for f in dados["frases"] for w in f["palavras"]))
    d = list(range(len(hip) + 1))
    for i in range(1, len(ref) + 1):
        prev, d[0] = d[0], i
        for j in range(1, len(hip) + 1):
            cur = min(d[j] + 1, d[j - 1] + 1, prev + (ref[i - 1] != hip[j - 1]))
            prev, d[j] = d[j], cur
    erros = d[len(hip)]
    return max(0.0, 1 - erros / max(1, len(ref))), erros, len(ref)


def guardar(dados, caminho):
    """Grava o .json. As séries da onda ficam numa linha cada (senão o ficheiro teria milhares de linhas)."""
    o = dados.get("onda")
    if not o:
        with open(caminho, "w", encoding="utf-8") as f:
            json.dump(dados, f, ensure_ascii=False, indent=1)
        return
    marcas, copia = {}, dict(o)
    for k, v in o.items():
        if isinstance(v, list) and k != "pausas":
            marcas[f"@@ONDA_{k}@@"] = json.dumps(v, ensure_ascii=False, separators=(",", ":"))
            copia[k] = f"@@ONDA_{k}@@"
    txt = json.dumps({**dados, "onda": copia}, ensure_ascii=False, indent=1)
    for m, v in marcas.items():
        txt = txt.replace(json.dumps(m), v)
    with open(caminho, "w", encoding="utf-8") as f:
        f.write(txt)


def resumo(dados):
    linhas = []
    for f in dados["frases"]:
        ws = " ".join(
            (w["texto"].upper() if w["intensidade"] >= 0.8 else w["texto"]) for w in f["palavras"])
        marca = ("☆" if f.get("momento_tipo") == "calmo" else "★") if f.get("momento") else " "
        linhas.append(f'{f["inicio"]:6.2f}s  {f["voz"]}{marca} {f["emocao"]:<8} ritmo {f["ritmo"]:.2f}  | {ws}')
    return "\n".join(linhas)


def resumo_vozes(dados):
    """Uma linha por voz: modo de falar medido e a fonte que a demo escolhe."""
    linhas = []
    for v in dados.get("vozes", []):
        m = v.get("modo")
        if not m:
            continue
        tom = f'{m["variacao_tom_st"]:.1f} st' if m.get("variacao_tom_st") is not None else "–"
        linhas.append(f'{v["id"]}: {m["estilo"]:<11} ({m["fonte"]})  expressividade {m["expressividade"]:.2f}'
                      f'  · variação do tom {tom} · da força {m["variacao_forca"]:.2f} · legato {m["legato"]}'
                      f'  · {m["palavras"]} palavras{"  (poucos dados)" if m.get("poucos_dados") else ""}')
    return "\n".join(linhas)
