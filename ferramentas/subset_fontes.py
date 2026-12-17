"""Reduz as fontes Dito ao que o português, inglês, espanhol e francês precisam, mantendo todos os eixos.
Uso: python3 subset_fontes.py ORIGEM.woff2 DESTINO.woff2"""
import sys
from fontTools import subset

UNICODES = "U+0020-007E,U+00A0-00FF,U+0152-0153,U+2013-2014,U+2018-201E,U+2026,U+00AB,U+00BB,U+2039-203A,U+20AC"

def reduzir(origem, destino):
    subset.main([origem, f"--unicodes={UNICODES}", "--layout-features=*", "--flavor=woff2",
                 "--no-hinting", "--desubroutinize", "--notdef-outline", f"--output-file={destino}"])

if __name__ == "__main__":
    reduzir(sys.argv[1], sys.argv[2])
