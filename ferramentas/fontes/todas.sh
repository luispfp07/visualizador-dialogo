#!/bin/sh
# Faz as oito fontes variáveis a partir do desenho normal de oito fontes livres que não são variáveis (cerca de 6 min em 4 núcleos).
# uso: sh ferramentas/fontes/todas.sh PASTA [FONTE...]   (precisa de python3 com fonttools, brotli, numpy e uharfbuzz, e de npm para descarregar as fontes)
# Os dois números: a haste mais fina e a mais preta, em altura de letra. Para lá disso as letras partem-se ou fecham-se.
set -e
export OPENBLAS_NUM_THREADS=1 FACETAS=1 AQUI="$(cd "$(dirname "$0")" && pwd)" P="$(mkdir -p "$1" && cd "$1" && pwd)"; shift; QUAIS=" $* "
faz() {
  case "$QUAIS" in "  "|*" $2 "*) ;; *) return 0;; esac
  mkdir -p "$P/$1" && cd "$P/$1"; O="package/files/$1-latin-400-normal.woff2"; [ -f "$O" ] || { npm pack --silent "@fontsource/$1" >/dev/null && tar xzf ./*.tgz; }
  python3 "$AQUI/preparar.py" "$O" base.ttf "$4" "$5" $6 && python3 "$AQUI/build_dito.py" base.ttf eixos.ttf "$3" "" && python3 "$AQUI/acabar.py" eixos.ttf "$O" "$P/$2.woff2" $6
  python3 "$AQUI/amostra.py" "$P/$2.woff2" "$P/amostra-${2#Dito}.woff2" "${3#Dito }" 400
}
faz lobster DitoCursiva "Dito Cursiva" .055 .18 ligada &
faz gochi-hand DitoMao "Dito Mão" .045 .185 &
faz courier-prime DitoMaquina "Dito Máquina" .042 .158 igual &
faz pirata-one DitoGotica "Dito Gótica" .052 .165 &
wait
faz dm-serif-display DitoContraste "Dito Contraste" .05 .22 &
faz righteous DitoDeco "Dito Déco" .042 .2 &
faz bangers DitoBD "Dito BD" .07 .185 &
faz audiowide DitoDigital "Dito Digital" .04 .18 &
wait
