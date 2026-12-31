"""Junta os ficheiros da app (sem testes nem ferramentas) em dist/, pronta a publicar como artefacto ou no GitHub Pages.
Uso: python3 ferramentas/publicar_artefacto.py"""
import shutil, pathlib
RAIZ = pathlib.Path(__file__).resolve().parents[1]
DIST = RAIZ / 'dist'
if DIST.exists(): shutil.rmtree(DIST)
DIST.mkdir()
shutil.copy(RAIZ / 'index.html', DIST)
for pasta in ['css', 'js', 'fontes', 'exemplos']:
    shutil.copytree(RAIZ / pasta, DIST / pasta, ignore=shutil.ignore_patterns('analise', '__pycache__'))
for pasta in ['harfbuzz', 'woff2']: # os contornos para exportar em vetores
    shutil.copytree(RAIZ / 'vendor' / pasta, DIST / 'vendor' / pasta)
total = 0
for f in sorted(DIST.rglob('*')):
    if f.is_file():
        total += f.stat().st_size
        print(f'{f.stat().st_size:>10}  {f.relative_to(DIST)}')
print(f'total {total/1048576:.2f} MB (sem o exemplo: {(total - (DIST/"exemplos/hereditary.dialogo.json").stat().st_size)/1048576:.2f} MB)')
