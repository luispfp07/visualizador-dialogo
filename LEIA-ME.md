# Visualizador de Diálogo · app

No ar: https://luispfp07.github.io/visualizador-dialogo/ (GitHub Pages, branch main). Para usar no computador sem o site: COMO-ABRIR.txt (servidor.py).

Parte A (sem análise) como artefacto: https://claude.ai/artifact/MdyyiSyhSfMKzxxGTRj6bM (17 dez; a v40 não foi tocada).
Parte B (botão Analisar, no browser) só funciona num endereço próprio (GitHub Pages): o artefacto não deixa descarregar modelos.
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

## Parte B · Analisar no browser (28 dez)
Mesma sequência da célula 4 do caderno, sem servidor: Demucs htdemucs (ONNX) → pyannote segmentation 3.0 + WeSpeaker ResNet34 (quem fala) → Whisper small com tempos por palavra (transformers.js) → medidas da voz em numpy (analise/curvas_np.py, algoritmos do Praat) → regras do caderno (analise/dialogo_voz.py, igual ao do caderno) em Pyodide → emotion2vec+ large e, em inglês, emoção do texto.
- Código: js/analise/ (trabalhador.js corre tudo num Worker), analise/*.py, js/passos/analisar.js.
- Modelos: Hugging Face, ~1,2 GB na 1.ª vez, ficam no browser (Cache Storage). O GitHub Pages não manda os cabeçalhos de isolamento; o coi-serviceworker.min.js (carregado por js/isolar.js, fora do artefacto) trata disso.
- Testes: `node --test testes/*.test.mjs` (espectro, reamostrar); `node testes/analise/servidor.mjs 8766 PASTA_MODELOS` e depois `node testes/analise/browser.mjs VIDEO.webm 3` (Chromium de ponta a ponta, modelos locais com `?modelos=local:/models/`; o servidor faz de Hugging Face, com pedidos de pedaços); `node testes/analise/cena_node.mjs` (Node) e `python3 testes/analise/comparar.py SAIDA.json REFERENCIA.json`.
- Resultados 28 dez, Hereditary inteira (Node) vs caderno corrigido: texto WER 6,6%, quem fala 92%, início das palavras mediana 0,11 s, emoção igual em 36/62 frases, 3 min num CPU de 8 núcleos. Browser (Chromium do contentor): excerto de 45 s em 111 s.
- Diferenças conhecidas para o caderno: o Whisper do transformers.js não dá confiança por palavra (sem dúvidas de palavra por agora); 51 frases contra 67 no corrigido.

## Licenças do que vai em vendor/
transformers.js (Apache-2.0), onnxruntime-web (MIT), Pyodide e numpy (MPL-2.0 / BSD), coi-serviceworker (MIT). Modelos: Demucs (MIT), pyannote segmentation (MIT), WeSpeaker (Apache-2.0), Whisper (MIT), emotion2vec+ (licença do modelo FunASR), DistilRoBERTa emoção (Apache-2.0). Fontes Dito: OFL.

## Versão de 28 dez à noite (melhorada pelo Luís fora desta cópia)
Novo: exportar .mov ProRes 4444 com alfa (js/exportar/prores.js, codificador em JS) e .mp4 com som; tinta clara/escura; legendas .srt/.vtt como entrada; linha do tempo; cena de exemplo própria (exemplos/pasteis.dialogo.json); motor com receitas de emoção mais fortes, hierarquia por força e linhas que não se tocam (já não é a v40).
Juntado aqui: a língua é detetada sozinha por defeito (Whisper, só entre pt/en/es/fr; fica em origem.idioma_detetado).
Testes: `node --test` passa; testes/browser/fluxo.mjs e paridade.mjs foram escritos para a interface e o motor anteriores e precisam de ser refeitos (o motor deixou de ser igual à v40 de propósito).
