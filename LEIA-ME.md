# Visualizador de Diálogo · app

No ar: https://luispfp07.github.io/visualizador-dialogo/ (GitHub Pages, branch main). Para usar no computador sem o site: COMO-ABRIR.txt (servidor.py).

Parte A (sem análise) como artefacto: https://claude.ai/artifact/MdyyiSyhSfMKzxxGTRj6bM (17 dez; a v40 não foi tocada).
Parte B (botão Analisar, no browser) só funciona num endereço próprio (GitHub Pages): o artefacto não deixa descarregar modelos.
Plano: ../plano/2026-12-17-plano-app.md · Sistema: ../sistema/tokens.css

## Correr e testar
- Servidor: `python3 servidor.py` nesta pasta, em http://localhost:8770/
- Lógica: `node --test testes/*.test.mjs`
- A app no Chrome, sem instalar nada: `node testes/browser/app.mjs`
- Testes antigos, com caminhos da máquina onde foram escritos (Playwright em /opt/node22; pngjs+pixelmatch em /tmp/pngtools):
  `node testes/browser/paridade.mjs` (regressão do motor contra testes/browser/referencia/motor_*.png; `--referencia` volta a gravá-las, `--v40` compara com a v40), `node testes/browser/ajustes-motor.mjs`, `node testes/browser/fluxo.mjs` (39 verificações).
- testes/browser/media/ e referencia/ ficam fora do repositório público (excerto e imagens da Hereditary).
- Motor: js/motor/motor.js, editado à mão desde 28 dez. Nasceu de vozes_v40.html por ferramentas/extrair_motor.py, que já não o substitui.
- Publicar: `python3 ferramentas/publicar_artefacto.py` → dist/ → publish_files (capacidades: downloads, ui).

## Decisões de construção (17 dez)
- Fontes: o subset só tira glifos (3%); o peso (gvar, 12 eixos com muitas regiões intermédias) não desce sem refazer as fontes. Ganho real: deixam de ir em base64 (v40 4,96 MB → app 3,4 MB).
- Dúvidas: palavra com confiança < 0,2 e 3+ letras; emoção com confiança < 0,3 (Hereditary: 19).
- Firefox/WebKit não se instalam no contentor: testar no portátil.

## Parte B · Analisar no browser (28 dez)
Mesma sequência da célula 4 do caderno, sem servidor: Demucs htdemucs (ONNX) → pyannote segmentation 3.0 + WeSpeaker ResNet34 (quem fala) → Whisper small com tempos por palavra (transformers.js) → medidas da voz em numpy (analise/curvas_np.py, algoritmos do Praat) → regras do caderno (analise/dialogo_voz.py, igual ao do caderno) em Pyodide → emotion2vec+ large e, em inglês, emoção do texto.
- Código: js/analise/ (trabalhador.js corre tudo num Worker), analise/*.py, js/passos/analisar.js.
- Modelos: Hugging Face, ~1,3 GB na 1.ª vez (alinhador: +95 MB em inglês, +241 MB em português), ficam no browser (Cache Storage). O GitHub Pages não manda os cabeçalhos de isolamento; o coi-serviceworker.min.js (carregado por js/isolar.js, fora do artefacto) trata disso.
- Testes: `node --test testes/*.test.mjs` (espectro, reamostrar); `node testes/analise/servidor.mjs 8766 PASTA_MODELOS` e depois `node testes/analise/browser.mjs VIDEO.webm 3` (Chromium de ponta a ponta, modelos locais com `?modelos=local:/models/`; o servidor faz de Hugging Face, com pedidos de pedaços); `node testes/analise/cena_node.mjs` (Node) e `python3 testes/analise/comparar.py SAIDA.json REFERENCIA.json`.
- Resultados 28 dez, Hereditary inteira (Node) vs caderno corrigido: texto WER 6,6%, quem fala 92%, início das palavras mediana 0,11 s, emoção igual em 36/62 frases, 3 min num CPU de 8 núcleos. Browser (Chromium do contentor): excerto de 45 s em 111 s.
- Diferenças conhecidas para o caderno: o Whisper do transformers.js não dá confiança por palavra (sem dúvidas de palavra por agora); 51 frases contra 67 no corrigido.

## Licenças do que vai em vendor/
transformers.js (Apache-2.0), onnxruntime-web (MIT), Pyodide e numpy (MPL-2.0 / BSD), coi-serviceworker (MIT). Modelos: Demucs (MIT), pyannote segmentation (MIT), WeSpeaker (Apache-2.0), Whisper (MIT), emotion2vec+ (licença do modelo FunASR), DistilRoBERTa emoção (Apache-2.0). Fontes Dito: OFL.

## Versão de 28 dez à noite (melhorada pelo Luís fora desta cópia)
Novo: exportar .mov ProRes 4444 com alfa (js/exportar/prores.js, codificador em JS) e .mp4 com som; tinta clara/escura; legendas .srt/.vtt como entrada; linha do tempo; cena de exemplo própria (exemplos/pasteis.dialogo.json); motor com receitas de emoção mais fortes, hierarquia por força e linhas que não se tocam (já não é a v40).
Juntado aqui: a língua é detetada sozinha por defeito (Whisper, só entre pt/en/es/fr; fica em origem.idioma_detetado).
Testes refeitos para a interface e o motor novos: node --test 37/37, fluxo 39/39, paridade 26/26.

## Afinação da análise (28 dez, noite)
- Tempos das palavras: o Whisper (transformers.js) dá o início ~0,12 s e o fim ~0,15 s atrasados. `acertarTempos` (modelos.js) recua-os e apara-os ao envelope de energia. Hereditary: início mediana 0,04 s, p90 0,15 s (era 0,11/0,26).
- Fala baixa: além dos segmentos do pyannote, `falaBaixa` junta zonas de energia (≥ p95 − 25 dB) e cada zona é normalizada a −20 dBFS antes do Whisper. Filtro contra frases inventadas em zonas curtas (> 8 palavras/s ou "thank you"/"obrigado"...). Recuperou "Fine.", "say", "All right", "She didn't want to go to the party".
- Sussurro (dialogo_voz.py, também no caderno): uma voz com menos de 10 palavras compara-se com a mediana da cena inteira.
- Vogal prolongada LIGADA de novo com alinhador (js/analise/alinhar.js, pedido do Luís 28 dez 22h23): wav2vec2 por letras, os mesmos modelos que o WhisperX do caderno escolhe (inglês onnx-community/wav2vec2-base-960h-ONNX q8, 95 MB; português onnx-community/wav2vec2-large-xlsr-53-portuguese-ONNX q4, 241 MB; espanhol/francês sem alinhador → vogal prolongada desligada). Se uma palavra alinhada tiver ≥ 0,2 s de silêncio dentro, fica o troço com mais som. Hereditary: marca tried, slay, can't (as três com vogal esticada no espectrograma). Tempo do alinhador: 7 s (Hereditary, inglês) e 45 s (cena de 197 s, português) no Chromium do contentor.
- O alinhador confirma (sem usar o caderno) o atraso do Whisper: início +0,10 s, fim +0,17 s; depois de acertarTempos, ±0,01 s.
- Tempos do Whisper que saltam para lá do pedaço ouvido ficam dentro dele (visto: "Tchau." 20 s depois do fim do vídeo).
- Corrigido: saltar para além do fim de um vídeo mais curto que o diálogo puxava o tempo para o fim do vídeo.
- Concordância com o caderno na Hereditary (o caderno também erra, ex.: "Hey, Dad." onde se diz "Peter."; não é verdade objetiva): texto 94,7% (WER 5,3%), quem fala 91%, emoção 37/65, intensidade r = 0,88.

## Microfone em tempo real (29 dez; na app desde 31 dez)
Segundo modo de entrada, ao lado do vídeo: "Falar ao microfone" em Carregar abre o passo Microfone (js/passos/microfone.js). `microfone.html` é o mesmo com o palco no ecrã todo. Os dois usam js/microfone/gravador.js, que abre os modelos, liga o som ao palco e entrega o resultado sem conhecer a página.
- Depois de "Parar", a gravação (.wav e .dialogo.json) abre-se como a cena de um vídeo: Corrigir, Ajustar e Exportar são os mesmos. Som e texto ficam no IndexedDB e aparecem em "Continuar onde ficaste".
- "Acabar já" salta a releitura da emoção de cada frase: ficam as leituras feitas enquanto se falava. Sem isso, no contentor (sem placa gráfica) a espera foi de 10 s para 17 s de fala.
- Sair do passo a meio de uma gravação para-a e abre-a. Entrar em Analisar fecha os modelos do microfone, para libertar memória.
- Teste de ponta a ponta: `node testes/browser/microfone-app.mjs SOM.wav pt 16` (com testes/analise/servidor.mjs a correr).
Conceito escolhido pelo Luís: palavra a palavra, e a emoção afina a frase no fim.
- `js/microfone/`: captura.js (16 kHz, sem ganho automático), medidas.js (volume, agudos, tom, força relativa a quem fala, deteção de fala), ouvinte.js (o modelo de transcrição em tempo real), texto.js (parte as palavras em frases, decide a emoção), sessao.js (junta tudo, sem ecrã), palco.js (usa o motor sem o alterar; as letras deslizam entre composições), ouvir.js (três trabalhadores, todos no processador: Kroko, emotion2vec+ e WeSpeaker).
- Transcrição: [Kroko ASR](https://huggingface.co/Banafo/Kroko-ASR), modelos da comunidade (CC BY-SA), 156 MB por língua, versão "64". Ouve blocos de 1,28 s uma só vez e não volta atrás. Uma palavra entra quando já não pode receber mais letras; a pontuação pode chegar no bloco seguinte.
- A barra mostra o atraso: do fim da palavra dita até ela aparecer. "Guardar som e texto" dá um .wav e um .dialogo.json que abrem na app.
- A força usa pesos volume 0,40 / agudos 0,35 / tom 0,25 (nos vídeos o volume vale 0,20 porque a mistura do som iguala gritos e falas calmas).
- Efeitos ao vivo (momentos.js, sessao.js `notar`, palco.js), todos medidos no som ou nas palavras já ouvidas, sem modelos novos nem mais atraso:
  - Letra segura: a boca parada no mesmo som ≥ 0,45 s e ≥ 2,2 vezes o habitual de quem fala. Volta a medir-se em cada bloco enquanto a palavra é a última. Nas quatro gravações de fala marca 5 palavras em 1008; numa canção, 37 em 301.
  - Tom: os saltos de oitava dentro de uma palavra dobram-se (pareciam vibrato). Fluidez: o motor calcula-a com os tempos da voz, não com a hora do ecrã.
  - Início repetido: tratado no palco, porque o motor só o reconhece com três palavras da frase nova.
  - Sussurro: frase com ≥ 68% do som sem voz e ≥ 10 dB abaixo do habitual. Afinado com sussurro sintético, por confirmar com sussurro verdadeiro ao microfone.
  - Momentos: regras do caderno, mas decididos logo que se ouve a palavra seguinte; no máximo 1 por 10 s e cerca de 3% das palavras. Um momento fica 0,9 s sozinho no ecrã.
- Vozes (vozes.js, sessao.js `identificar`): WeSpeaker (27 MB, terceiro trabalhador) lê a impressão de cada unidade de fala (palavras seguidas, até 2 s) e compara-a com as vozes já ouvidas nesta sessão. Só as primeiras palavras depois de uma pausa esperam pela resposta (até 0,4 s). Palavras com a voz certa, em repetição ao vivo: 93% e 96% em duas cenas de filme corrigidas de ouvido (sem isolar a voz da música). Sem nenhuma pausa entre as duas pessoas, a troca pode chegar até 2 s atrasada. Um sussurro não tem impressão: fica de quem falava.
  - Força, sussurro e modo de falar aprendem-se por pessoa. O tipo de letra (Dito ou Dito Serif) sai do modo de falar, revisto às 12, 30 e 60 palavras; duas pessoas com modos parecidos ficam com a mesma letra e distinguem-se pela cor e pelo lugar.
- Testes: `node testes/browser/efeitos-microfone.mjs` (os efeitos com um guião); `node testes/browser/vozes-microfone.mjs` (duas pessoas); `node --test testes/microfone.test.mjs`; com `testes/analise/servidor.mjs 8766 PASTA` a correr, `node testes/browser/microfone.mjs` (palco com um guião), `node testes/browser/atraso.mjs SOM.f32 en 0 58 0.3` (atraso com relógio simulado) e `node testes/analise/microfone.mjs SOM.wav 30 en emocao` (ponta a ponta).
- Porque não o Whisper: relê a fala inteira a cada passagem. No MacBook Air do Luís (WebGPU, small) cada leitura demorava 6,6 s em uso real e 2 a 4 s isolada, sem emoção nem animação (1 a 1,4 s fixos do codificador, ~50 ms por símbolo). Numa fala corrida de 58 s: atraso típico 12,9 s, máximo 17,4 s. Tirar os tempos por palavra não ajudava. O Kroko demora 0,28 s por bloco no mesmo portátil, com um só fio.
- Atraso com o Kroko, medido ao vivo no portátil do Luís (29 dez, 87 s em português, emoção ligada): típico 1,5 s, 9 em 10 até 1,9 s, máximo 2,3 s. No fim a página mostra os três números; o .json guarda cada leitura em `origem.medicoes`.
- Acerto do texto: na cena em português corrigida de ouvido, 29,4% de palavras erradas (30,7% sem o ganho e o `CALAR` de ouvinte.js; Whisper small na análise: 29%). Procura em feixe não ajuda. O Parakeet v3, com 20 s de contexto, erra 24,4%, mas pesa mais 670 MB e só serve depois de falar.
- Emoção em fala corrida: lê-se a cada bloco nos últimos 2,5 s de som, e cada frase já nasce com ela (antes só chegava no fim, quando a frase seguinte já estava no ecrã, e perdia-se). A emoção final junta a leitura da frase inteira com as feitas a meio: uma leitura só muda de emoção em 14% das frases se a janela mexer 0,1 s; com três ou quatro, em 8 a 11%.
- O motor junta frases seguidas sem ponto final até 16 palavras; ao vivo isso sobrepunha frases no ecrã, e palco.js evita-o. Teste: `node testes/browser/corrida.mjs`.

## Versão de 31 dez à tarde
As receitas de emoção, a composição e o tempo do motor não mudaram. Novo à volta delas:
- **Porquê** (js/leitura.js, tecla P; vem fechado ao abrir e a app lembra-se da escolha): por baixo do palco, a palavra que se está a ouvir, com o que se mediu (força, ritmo, emoção, tom) e o que cada coisa fez à letra. `motor.leitura(t)` volta a compor a frase inteira sem uma causa de cada vez, num palco escondido, e compara a letra final (eixos e tamanho). Se a palavra teve de ser estreitada para caber na linha, o painel di-lo. Também diz de onde vem a Dito Serif (o modo de falar da voz). Em janelas de 600 a 900 px e em telemóveis deitados fica ao lado do palco; num telemóvel ao alto fica por baixo dos comandos, sem as barras, e não aparece em Carregar.
- **Legenda** (js/legenda.js, tecla L): troca a letra por uma legenda normal, no mesmo sítio e tempo. Em Exportar, "Comparação lado a lado" grava as duas num só .mp4 (lado a lado ao alto, uma por cima da outra em vídeos deitados).
- **Cartaz da cena** (js/exportar/cartaz.js): todas as falas numa folha A3, à mesma escala, com o espaço a crescer com o silêncio (até 3 s), na mesma medida em todas as colunas; um silêncio na mudança de coluna fica no alto da seguinte. PDF ou PNG a 300 pontos por polegada; a imagem dentro do PDF é um JPEG, não são curvas. Em papel usa uma tinta própria (`tinta: 'papel'`), que só o cartaz pede.
- Exportar: um fotograma igual ao anterior já não se volta a desenhar. Na cena de exemplo repete-se 1 em cada 6. Comparadas 300 imagens com a versão anterior: 299 iguais byte a byte, uma (a de 1,44 s) com 434 píxeis diferentes, que a olho não se notam; a causa ficou por apurar.
- Corrigido: com a Emoção a 0, a raiva ainda engrossava as palavras fortes. Com a Emoção a 1 (o normal) nada muda.
- Corrigido: na linha do tempo o texto que não cabe acaba em reticências; o interruptor do vídeo só aparece quando há vídeo.

## 31 dez 2026 (tarde): a letra fala em todo o lado
Reforço da identidade "Prova tipográfica", escolhido pelo Luís entre três propostas. O motor e as cores das vozes não mudaram.
- **Corrigir**: cada frase da lista escreve-se com os eixos com que aparece no palco (js/forma.js: um segundo motor, escondido, compõe uma frase de cada vez, primeiro a que está à vista). A frase aberta para corrigir fica em Atkinson. A letra da voz (A, B…) acompanha sempre a cor.
- **Passos, títulos e Exportar** usam o Dito; os botões, campos e notas continuam em Atkinson (tokens `--dito-baixo`, `--dito-alto`, `--dito-titulo`).
- **Microfone**: as quatro palavras "Fala", do sussurro ao grito, são o medidor do volume enquanto se grava.
- Corrigido: parado, um salto no tempo deixava a frase anterior por cima da nova (`app.arrastar`, em js/main.js).

## Marca (31 dez)
"A mesma letra, duas vozes": um D cortado a meio, em cima Dito preta (grito), em baixo Dito fina (sussurro), nas cores das vozes A e B. No nome, o peso desce de letra para letra.
- `python3 ferramentas/marca.py` desenha tudo a partir da fonte e dos tokens: icone.svg, marca/*.svg e o logótipo do topo em index.html. `node ferramentas/marca_png.mjs` faz partilha.png e icone-180.png.
- O favicon tem a metade fina mais grossa do que o símbolo grande, para se ver a 16 px.

## Exportar em vetores (31 dez)
- "Vetores": um .zip com um .svg por frase, sem fundo, com a frase inteira e parada no sítio que ocupa no vídeo. Cada palavra é um grupo, cada letra é uma forma.
- "Cartaz da cena": o PDF passou a ser em contornos (era uma imagem JPEG) e há também SVG. O PNG não mudou.
- js/exportar/contornos.js lê as letras que o motor deixou paradas (eixos, cor, matriz) e pede os contornos ao HarfBuzz (vendor/harfbuzz), com o mesmo ficheiro de fonte, aberto por vendor/woff2. Só se descarrega quando se exporta em vetores.
- O browser arredonda a linha de base de cada letra ao píxel; os contornos não. A diferença chega a 1 px do palco na altura.
- Não passa por imagens: funciona nos Safari antigos, onde o resto da exportação não funciona. A sombra que a tinta automática às vezes junta sobre vídeo claro não vai nos vetores.
- Teste: `node testes/browser/app.mjs vetores` compara o cartaz em contornos com o cartaz em imagem, fala a fala.

## Medo e tristeza misturados (31 dez)

- `js/motor/mistura.js` dá mais peso à mais forte ao desenhar (60/40 desenha-se como 88/12; decisão de 31 dez). Os dados e as percentagens mostradas ficam como a análise os deu.

## A fonte de cada voz (31 dez)
- Em Ajustar, "Fonte": a automática (expressiva em Dito Serif, as outras em Dito) ou uma de dez, escolhida para a cena, para uma voz ou para uma frase. Vale no palco, na lista de frases, no Porquê e em todas as exportações. Fica em `ajustes` como `fonte`, e desfaz-se como os outros ajustes.
- js/fontes.js tem a lista, a espessura da haste por peso (para nenhuma letra ficar num fio) e até onde a tinta chega. Cada fonte (0,5 a 1,1 MB) só se descarrega quando uma voz a usa; a lista mostra amostras de 2 KB.
- As oito novas nasceram do desenho normal de fontes que não são variáveis. `sh ferramentas/fontes/todas.sh PASTA` volta a fazê-las (cerca de 6 minutos; precisa também de numpy e shapely): letra.py redesenha cada letra noutro peso, preparar.py junta os pesos, as larguras e as alturas, build_dito.py cria ANGL, ROND, WOBL e slnt, acabar.py faz os espaços entre pares de letras e o ficheiro leve. tabelas.py mede o que js/fontes.js guarda.
- A BD só tem maiúsculas.

## As fontes, redesenhadas por dentro (31 dez, noite)
- **Peso**: cada traço é medido no contorno e levado à espessura pedida. As hastes ficam todas iguais, os fios não desaparecem, os olhos das letras não se fecham e as alturas não saem do sítio. No fim, cada letra leva uma nota (peças partidas, olhos fechados, bicos, espessura); se não passar, experimentam-se caminhos mais prudentes e fica o melhor.
- **Largura e altura**: o que está na horizontal vem de um peso e o que está na vertical vem de outro, para as hastes ficarem certas depois de apertar ou alargar. Nunca se espalma uma letra.
- **Alturas verdadeiras** (YTLC e YTUC, com os números da Dito): na tristeza e na surpresa, as oito mudam de altura pelo desenho. Só a Dito Serif continua com a escala (decisão do Luís, justificada na tese).
- **Pares de letras**: cada letra do palco é um elemento à parte e o browser não lhes acertava os espaços (AV, To, r.). O motor lê agora o acerto na própria fonte (`parEm`), em todas as fontes.
- **Algarismos** do palco alinhados pelas maiúsculas e com a sua largura natural, também nos vetores.
- **Cursiva**: as letras ligam-se, por isso não se afastam nem rodam uma a uma.
- Ficheiros mais leves: aligeirar.py tirou à Dito e à Dito Serif os pontos que se adivinham pelos vizinhos (desvio máximo de 3 milésimos da altura da letra).
