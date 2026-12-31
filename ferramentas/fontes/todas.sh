#!/bin/sh
# Faz as oito fontes variáveis a partir do desenho normal de oito fontes livres que não são variáveis (cerca de 2 min).
# uso: sh ferramentas/fontes/todas.sh PASTA   (precisa de python3 com fonttools, brotli e numpy, e de npm para descarregar as fontes)
# Os dois números: até onde afina (parte da espessura original) e quanto engrossa (em). Para lá disso as letras partem-se ou fecham-se.
set -e
export OPENBLAS_NUM_THREADS=1 AQUI="$(cd "$(dirname "$0")" && pwd)" P="$(mkdir -p "$1" && cd "$1" && pwd)"
faz() {
  mkdir -p "$P/$1" && cd "$P/$1" && npm pack --silent "@fontsource/$1" >/dev/null && tar xzf ./*.tgz
  python3 "$AQUI/preparar.py" "package/files/$1-latin-400-normal.woff2" base.ttf "" 62 150 "$4" "$5" && python3 "$AQUI/build_dito.py" base.ttf "$P/$2.woff2" "$3" ""
  python3 "$AQUI/amostra.py" "$P/$2.woff2" "$P/amostra-${2#Dito}.woff2" "${3#Dito }" 400
}
faz lobster DitoCursiva "Dito Cursiva" .5 .06 &
faz gochi-hand DitoMao "Dito Mão" .42 .06 &
faz courier-prime DitoMaquina "Dito Máquina" .55 .085 &
faz pirata-one DitoGotica "Dito Gótica" .5 .05 &
wait
faz dm-serif-display DitoContraste "Dito Contraste" .5 .07 &
faz righteous DitoDeco "Dito Déco" .32 .06 &
faz bangers DitoBD "Dito BD" .5 .05 &
faz audiowide DitoDigital "Dito Digital" .32 .05 &
wait
