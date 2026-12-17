# Visualizador de Diálogo · app (Parte A)

Artefacto: https://claude.ai/artifact/MdyyiSyhSfMKzxxGTRj6bM (criado a 17 dez; a v40 não foi tocada).
Plano: ../plano/2026-12-17-plano-app.md · Sistema: ../sistema/tokens.css

## Correr e testar
- Servidor: `http-server -p 8765 -c-1` na raiz de project-files.
- Lógica: `node --test testes/*.test.mjs`
- Browser (Playwright em /opt/node22; pngjs+pixelmatch em /tmp/pngtools):
  `node testes/browser/paridade.mjs` (motor = v40 ao píxel), `node testes/browser/ajustes-motor.mjs`, `node testes/browser/fluxo.mjs` (23 verificações).
- Motor: gerado por `python3 ferramentas/extrair_motor.py` a partir de vozes_v40.html. Não editar js/motor/motor.js à mão.
- Publicar: `python3 ferramentas/publicar_artefacto.py` → dist/ → publish_files (capacidades: downloads, ui).

## Decisões de construção (17 dez)
- Fontes: o subset só tira glifos (3%); o peso (gvar, 12 eixos com muitas regiões intermédias) não desce sem refazer as fontes. Ganho real: deixam de ir em base64 (v40 4,96 MB → app 3,4 MB).
- Dúvidas: palavra com confiança < 0,2 e 3+ letras; emoção com confiança < 0,3 (Hereditary: 19).
- Firefox/WebKit não se instalam no contentor: testar no portátil.
