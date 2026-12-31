# letras paradas só com o nome de cada fonte, para a lista de escolha não descarregar as fontes inteiras
import sys
from fontTools.ttLib import TTFont
from fontTools import subset
from fontTools.varLib import instancer
src,dst,txt,w=sys.argv[1:5]
f=TTFont(src); a={x.axisTag:x.defaultValue for x in f['fvar'].axes}; a['wght']=float(w); f=instancer.instantiateVariableFont(f,a)
o=subset.Options(); o.layout_features=['kern']; o.flavor='woff2'; s=subset.Subsetter(o); s.populate(text=txt); s.subset(f); f.flavor='woff2'; f.save(dst)
