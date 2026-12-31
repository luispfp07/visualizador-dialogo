#!/usr/bin/env python3
"""Desenha a marca a partir dos contornos da Dito: "a mesma letra, duas vozes".

Escreve icone.svg, marca/*.svg e o <svg> do topo em index.html. As cores vêm de css/tokens.css.
Precisa de fonttools e brotli. Depois, os PNG: node ferramentas/marca_png.mjs
"""
import re
from pathlib import Path
from fontTools.ttLib import TTFont
from fontTools.pens.boundsPen import BoundsPen
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen

RAIZ = Path(__file__).resolve().parent.parent
FONTE = TTFont(RAIZ / 'fontes/Dito-sub.woff2')
TOKENS = dict(re.findall(r'--p-([\w-]+):(#\w+)', (RAIZ / 'css/tokens.css').read_text()))
GRITO, SUSSURRO = TOKENS['laranja-claro'], TOKENS['lilas-claro']
GRITO_PAPEL, SUSSURRO_PAPEL = TOKENS['laranja-escuro'], TOKENS['lilas-escuro']
TINTA, PALCO, PAPEL, CINZA = TOKENS['tinta-900'], TOKENS['palco-950'], TOKENS['papel-200'], TOKENS['camara-300']
# do grito ao sussurro, uma posição da fonte por letra de "Diálogo"
PESOS = [(1000, 128), (930, 122), (820, 116), (680, 110), (540, 106), (420, 102), (320, 100)]


def eixos(peso, largura):
    return dict(opsz=30, wght=peso, wdth=largura)


def contorno(letra, ax, matriz):
    glifos = FONTE.getGlyphSet(location=ax)
    glifo = glifos[FONTE.getBestCmap()[ord(letra)]]
    caneta = SVGPathPen(glifos, ntos=lambda v: f'{v:.2f}'.rstrip('0').rstrip('.'))
    glifo.draw(TransformPen(caneta, matriz))
    return caneta.getCommands(), glifo.width


def linha(texto, x, base, corpo, por_letra):
    s, saida = corpo / FONTE['head'].unitsPerEm, []
    for letra, ax in zip(texto, por_letra):
        d, largura = contorno(letra, ax, (s, 0, 0, -s, x, base))
        saida.append(d)
        x += largura * s
    return saida, x


def d_na_caixa(peso, x0, y0, x1, y1):
    """O D esticado até à caixa, para as duas metades coincidirem no corte."""
    ax = eixos(peso, 128)
    glifos = FONTE.getGlyphSet(location=ax)
    caneta = BoundsPen(glifos)
    glifos['D'].draw(caneta)
    a, b, c, d = caneta.bounds
    sx, sy = (x1 - x0) / (c - a), (y1 - y0) / (d - b)
    return contorno('D', ax, (sx, 0, 0, -sy, x0 - a * sx, y0 + d * sy))[0]


def simbolo(grito, sussurro, fino, fundo=None):
    caixa = (12.5, 12, 87.5, 88)
    placa = f'<rect width="100" height="100" rx="19" fill="{fundo}"/>' if fundo else ''
    return ('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><title>Diálogo</title>'
            '<clipPath id="grito"><path d="M0 0h100v50H0z"/></clipPath><clipPath id="sussurro"><path d="M0 50h100v50H0z"/></clipPath>'
            f'{placa}<path clip-path="url(#grito)" fill="{grito}" d="{d_na_caixa(1000, *caixa)}"/>'
            f'<path clip-path="url(#sussurro)" fill="{sussurro}" d="{d_na_caixa(fino, *caixa)}"/></svg>\n')


def logotipo(x=0, base=78, corpo=100):
    letras, fim = linha('Diálogo', x, base, corpo, [eixos(*p) for p in PESOS])
    return ''.join(letras[:3]), ''.join(letras[3:]), fim


grito, sussurro, largura = logotipo()
def logo(a, b):
    return (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 -8 {largura:.1f} 112"><title>Diálogo</title>'
            f'<path fill="{a}" d="{grito}"/><path fill="{b}" d="{sussurro}"/></svg>\n')


def partilha():
    a, b, fim = logotipo()
    escala = 1040 / fim
    a, b, _ = logotipo(80 - 4.7 * escala, 330, 100 * escala)
    nome, _ = linha('Visualizador de Diálogo', 80, 505, 38, [eixos(800, 110)] * 23)
    frase = 'A letra diz como a frase foi dita.'
    sub, _ = linha(frase, 80, 556, 34, [eixos(400, 100)] * len(frase))
    return (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 630" width="1200" height="630"><rect width="1200" height="630" fill="{PALCO}"/>'
            f'<path fill="{GRITO}" d="{a}"/><path fill="{SUSSURRO}" d="{b}"/><path fill="{PAPEL}" d="{"".join(nome)}"/><path fill="{CINZA}" d="{"".join(sub)}"/></svg>\n')


# até 48 px a metade fina engrossa, senão desaparece no separador do browser
(RAIZ / 'icone.svg').write_text(simbolo(GRITO, SUSSURRO, 560, PALCO))
M = RAIZ / 'marca'
M.mkdir(exist_ok=True)
for nome, svg in {'simbolo': simbolo(GRITO, SUSSURRO, 380, PALCO), 'simbolo-uma-cor': simbolo(TINTA, TINTA, 380),
                  'logotipo-escuro': logo(GRITO, SUSSURRO), 'logotipo-papel': logo(GRITO_PAPEL, SUSSURRO_PAPEL),
                  'logotipo-uma-cor': logo(TINTA, TINTA), 'partilha': partilha()}.items():
    (M / f'{nome}.svg').write_text(svg)
topo = (f'<svg class="marca" viewBox="0 -8 {largura:.1f} 112" role="img" aria-label="Diálogo">'
        f'<path class="marca-grito" d="{grito}"/><path class="marca-sussurro" d="{sussurro}"/></svg>')
html = (RAIZ / 'index.html').read_text()
html, n = re.subn(r'<span class="marca">Diálogo</span>|<svg class="marca".*?</svg>', lambda _: topo, html, flags=re.S)
assert n == 1, 'não encontrei a marca no topo de index.html'
(RAIZ / 'index.html').write_text(html)
