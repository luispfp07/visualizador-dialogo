// PNG da marca (partilha nas redes, ícone do iPhone), a partir dos SVG de ferramentas/marca.py. Precisa do Playwright.
import {createRequire} from 'node:module';
import {readFileSync} from 'node:fs';
const {chromium}=createRequire('/')('playwright');
const raiz=new URL('..',import.meta.url).pathname,b=await chromium.launch();
for(const [svg,png,w,h] of [['marca/partilha.svg','partilha.png',1200,630],['marca/simbolo.svg','icone-180.png',180,180]]){
  const p=await b.newPage({viewport:{width:w,height:h}});
  // o iPhone arredonda os cantos sozinho: o fundo vai até à margem
  await p.setContent(`<body style="margin:0">${readFileSync(raiz+svg,'utf8').replace('rx="19"','').replace('<svg ',`<svg style="display:block;width:${w}px;height:${h}px" `)}`);
  await p.screenshot({path:raiz+png});
}
await b.close();
