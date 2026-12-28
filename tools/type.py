"""Roboto Condensed (SIL OFL 1.1) -> src/type.js: outlines and kerning of the few signs the dashboard shows, cap height = 1. python3 tools/type.py"""
import json,os,glob,uharfbuzz as hb
from fontTools.ttLib import TTFont
from fontTools.varLib import instancer
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen
R='/usr/share/fonts/truetype/google-fonts/ofl/'; F=(glob.glob(R+'robotocondensed/RobotoCondensed[[]wght].ttf') or glob.glob(R+'**/Roboto[[]wdth,wght].ttf',recursive=True))[0]; ROOT=os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DIG='0123456789'; ALL=DIG+'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz/°×.:-+% '
def inst(w):
    t=TTFont(F); ax={a.axisTag:a for a in t['fvar'].axes}; loc={'wght':w}
    if 'wdth' in ax: loc['wdth']=75
    t=instancer.instantiateVariableFont(t,loc); q=f'/tmp/rc{w}.ttf'; t.save(q); return q
SETS={'big':(700,DIG+'PRND'),'bold':(700,ALL),'semi':(600,ALL),'med':(500,ALL)}
out={}
for k,(w,chars) in SETS.items():
    f=inst(w); D=''
    t=TTFont(D+f); gs=t.getGlyphSet(); cap=t['OS/2'].sCapHeight; order=t.getGlyphOrder(); face=hb.Face(hb.Blob.from_file_path(D+f)); font=hb.Font(face)
    def shape(s,feat={}):
        b=hb.Buffer(); b.add_str(s); b.guess_segment_properties(); hb.shape(font,b,feat); return [(order[i.codepoint],p.x_advance) for i,p in zip(b.glyph_infos,b.glyph_positions)]
    G={}
    for c in chars:
        n,a=shape(c)[0]; p=SVGPathPen(gs,ntos=lambda v:('%.3f'%v).rstrip('0').rstrip('.').replace('0.','.',1) if abs(v)<1 else ('%.3f'%v).rstrip('0').rstrip('.')); gs[n].draw(TransformPen(p,(1/cap,0,0,-1/cap,0,1))); G[c]=[round(a/cap,4),p.getCommands()]
    if k!='big':   # colon and plus raised to the middle of capitals and figures
        for c in ':+-':
            n,a=shape('1'+c+'1',{'case':True})[1]; p=SVGPathPen(gs,ntos=lambda v:('%.3f'%v).rstrip('0').rstrip('.')); gs[n].draw(TransformPen(p,(1/cap,0,0,-1/cap,0,1))); G[c]=[round(a/cap,4),p.getCommands()]
    tn={c:round(shape(c,{'tnum':True})[0][1]/cap,4) for c in DIG}; K={}
    for a in chars:
        for b in chars:
            d=(shape(a+b)[0][1]-shape(a)[0][1])/cap
            if abs(d)>.008: K[a+b]=round(d,3)
    out[k]={'g':G,'k':K,'t':tn['0']}; print(k,len(G),len(K),'tab',tn['0'],{c:G[c][0] for c in '0123' if c in G},cap)
lic=next((n.toUnicode() for n in TTFont(F)['name'].names if n.nameID==0),'')
open(ROOT+'/src/type.js','w').write('// Outlines of Roboto Condensed for the dashboard, cap height = 1. '+lic+'. SIL Open Font License 1.1, https://openfontlicense.org. Made by tools/type.py\nexport const FACE = '+json.dumps(out,ensure_ascii=False,separators=(',',':'))+';\n'); print(os.path.getsize(ROOT+'/src/type.js'),lic)
