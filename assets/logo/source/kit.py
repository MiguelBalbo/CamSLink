import math
import os; OUT=os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "kit")
ORANGE, INK = "#FF5F1F", "#16181D"
def f(v): return ("%.2f"%v).rstrip('0').rstrip('.')
def P(cx,cy,r,a): t=math.radians(a); return (cx+r*math.cos(t), cy+r*math.sin(t))
def band(cx,cy,r,w,a0,a1):
    ro,ri,c=r+w/2,r-w/2,w/2; sw=(a1-a0)%360 or 360; L=1 if sw>180 else 0
    o0,o1,i1,i0=P(cx,cy,ro,a0),P(cx,cy,ro,a1),P(cx,cy,ri,a1),P(cx,cy,ri,a0)
    return (f"M{f(o0[0])} {f(o0[1])}A{f(ro)} {f(ro)} 0 {L} 1 {f(o1[0])} {f(o1[1])}A{f(c)} {f(c)} 0 0 1 {f(i1[0])} {f(i1[1])}"
            f"A{f(ri)} {f(ri)} 0 {L} 0 {f(i0[0])} {f(i0[1])}A{f(c)} {f(c)} 0 0 1 {f(o0[0])} {f(o0[1])}Z")
def ring(cx,cy,r,w):  # full ring as two halves
    return band(cx,cy,r,w,0,180)+band(cx,cy,r,w,180,360)
def circ(cx,cy,r,ccw=False):
    s=0 if ccw else 1
    return f"M{f(cx+r)} {f(cy)}A{f(r)} {f(r)} 0 1 {s} {f(cx-r)} {f(cy)}A{f(r)} {f(r)} 0 1 {s} {f(cx+r)} {f(cy)}Z"
def cap(x1,y1,x2,y2,w):  # capsule (line with round caps), clockwise
    a=math.atan2(y2-y1,x2-x1); n=(-math.sin(a)*w/2, math.cos(a)*w/2); c=w/2
    p1=(x1-n[0],y1-n[1]); p2=(x2-n[0],y2-n[1]); p3=(x2+n[0],y2+n[1]); p4=(x1+n[0],y1+n[1])
    return (f"M{f(p1[0])} {f(p1[1])}L{f(p2[0])} {f(p2[1])}A{f(c)} {f(c)} 0 0 1 {f(p3[0])} {f(p3[1])}"
            f"L{f(p4[0])} {f(p4[1])}A{f(c)} {f(c)} 0 0 1 {f(p1[0])} {f(p1[1])}Z")
def rrect(x,y,w,h,r):
    return (f"M{x+r} {y}H{x+w-r}A{r} {r} 0 0 1 {x+w} {y+r}V{y+h-r}A{r} {r} 0 0 1 {x+w-r} {y+h}"
            f"H{x+r}A{r} {r} 0 0 1 {x} {y+h-r}V{y+r}A{r} {r} 0 0 1 {x+r} {y}Z")

# ---------- símbolo: corpo + corcunda (um só contorno), recortes evenodd
def symbol(small=False):
    # corpo 216x132 r28; corcunda à esquerda; lente-C centrada em (118,136)
    x,y,w,h,r = 20,70,216,132,28
    hx0,hx1,ht,hr = 52,112,52,14
    body=(f"M{x+r} {y}H{hx0}V{ht+hr}A{hr} {hr} 0 0 1 {hx0+hr} {ht}H{hx1-hr}A{hr} {hr} 0 0 1 {hx1} {ht+hr}V{y}"
          f"H{x+w-r}A{r} {r} 0 0 1 {x+w} {y+r}V{y+h-r}A{r} {r} 0 0 1 {x+w-r} {y+h}H{x+r}A{r} {r} 0 0 1 {x} {y+h-r}V{y+r}A{r} {r} 0 0 1 {x+r} {y}Z")
    cx,cy=118,136
    if small:   # corte p/ 16–32 px: traços mais grossos, abertura maior, sem detalhes finos
        neg=band(cx,cy,37,26,50,310)+circ(cx,cy,15)+band(cx,cy,76,24,-30,30)
    else:
        neg=band(cx,cy,38,20,48,312)+circ(cx,cy,13)+band(cx,cy,73,20,-34,34)
    return body+neg

# ---------- letreiro "Cam S-Link": geométrico, traço 20, pontas redondas (mesmo DNA do símbolo)
W=20
def wordmark():
    d=[]; xh_c, xr = 96, 34   # centro e raio (linha média) das letras de altura-x
    # C (caixa-alta): abertura de ±48°, igual à lente do símbolo
    d.append(band(60,80,50,W,48,312))
    # a: bojo + haste
    d.append(ring(165,xh_c,xr,W)); d.append(cap(199,62,199,130,W))
    # m
    x0=239; rr=28
    d.append(cap(x0,62,x0,130,W)); d.append(band(x0+rr,90,rr,W,180,360)); d.append(cap(x0+2*rr,90,x0+2*rr,130,W))
    d.append(band(x0+3*rr,90,rr,W,180,360)); d.append(cap(x0+4*rr,90,x0+4*rr,130,W))
    # S: bojo de cima menor (23) que o de baixo (27)
    sx=444; t,b=23,27; tc=20+10+t; bc=tc+t+b
    d.append(band(sx,tc,t,W,90,322)); d.append(band(sx,bc,b,W,270,142))
    # hífen
    d.append(cap(505,100,523,100,W))
    # L
    d.append(cap(561,30,561,130,W)); d.append(cap(561,130,605,130,W))
    # i
    d.append(cap(641,62,641,130,W)); d.append(circ(641,28,12))
    # n
    n0=679; nr=32
    d.append(cap(n0,62,n0,130,W)); d.append(band(n0+nr,94,nr,W,180,360)); d.append(cap(n0+2*nr,94,n0+2*nr,130,W))
    # k
    k0=781
    d.append(cap(k0,30,k0,130,W)); d.append(cap(k0+2,112,k0+46,68,W)); d.append(cap(k0+20,94,k0+56,130,W))
    return "".join(d), 847, 140    # largura e altura (0..140, linha de base em 140)

def svg(name, w, h, paths, title="Cam S-Link"):
    body="\n".join(f'<path fill="{c}" fill-rule="{rule}" d="{d}"/>' if not tr else f'<path fill="{c}" fill-rule="{rule}" transform="{tr}" d="{d}"/>'
                   for d,c,rule,tr in paths)
    open(f"{OUT}/{name}.svg","w").write(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {w} {h}" width="{w}" height="{h}" role="img" aria-labelledby="t"><title id="t">{title}</title>\n{body}\n</svg>\n')

S=symbol(); Ss=symbol(True); WM,ww,wh=wordmark()
for col,suf in [(ORANGE,"color"),(INK,"ink"),("#000","black"),("#FFF","white")]:
    svg(f"cam-s-link-symbol-{suf}",256,256,[(S,col,"evenodd",None)])
svg("cam-s-link-symbol-small",256,256,[(Ss,"#000","evenodd",None)])
svg("cam-s-link-symbol-small-color",256,256,[(Ss,ORANGE,"evenodd",None)])
# horizontal: símbolo 256 alto; letreiro com altura-de-caixa ≈ 0.42 da altura do corpo
sc=0.62; tx=280; ty=128-(140*sc)/2+6
HW=int(tx+ww*sc+20)
for scol,wcol,suf in [(ORANGE,INK,"color"),(ORANGE,"#FFF","color-on-dark"),("#000","#000","black"),("#FFF","#FFF","white")]:
    svg(f"cam-s-link-horizontal-{suf}",HW,256,[(S,scol,"evenodd",None),(WM,wcol,"nonzero",f"translate({tx} {f(ty)}) scale({sc})")])
# empilhado
ssc=0.5; VW=int(ww*ssc+40); sym_s=1.3; VH=int(256*sym_s*0.0+0)  # calc abaixo
sym_w=256*0.9; sx=(VW-sym_w)/2
VH=int(sym_w*0.78+140*ssc+40)
for scol,wcol,suf in [(ORANGE,INK,"color"),("#000","#000","black"),("#FFF","#FFF","white")]:
    svg(f"cam-s-link-stacked-{suf}",VW,VH,[(S,scol,"evenodd",f"translate({f(sx)} {f(-40*0.9)}) scale(0.9)"),
        (WM,wcol,"nonzero",f"translate(20 {f(sym_w*0.78-2)}) scale({ssc})")])
svg("cam-s-link-wordmark-ink",ww+20,160,[(WM,INK,"nonzero","translate(10 10)")])
# ícone de app: tile laranja, câmera branca (furos mostram o laranja)
def icon(name,bg,fg,src,scale=0.76,rx=0):
    s=1024*scale/256; off=(1024-256*s)/2
    rect=f'<rect width="1024" height="1024" rx="{rx}" fill="{bg}"/>'
    open(f"{OUT}/{name}.svg","w").write(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024" width="1024" height="1024"><title>Cam S-Link</title>{rect}<path fill="{fg}" fill-rule="evenodd" transform="translate({f(off)} {f(off-8)}) scale({f(s)})" d="{src}"/></svg>\n')
icon("app-icon-ios",ORANGE,"#FFF",S)
icon("app-icon-ios-dark",INK,ORANGE,S)
icon("app-icon-preview-rounded",ORANGE,"#FFF",S,rx=230)

# Android adaptativo: primeiro plano transparente (zona segura 66%), fundo e monocromático
def fg(name,col,src,scale=0.52):
    s_=1024*scale/256; off=(1024-256*s_)/2
    open(f"{OUT}/{name}.svg","w").write(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024" width="1024" height="1024"><title>Cam S-Link</title><path fill="{col}" fill-rule="evenodd" transform="translate({f(off)} {f(off-6)}) scale({f(s_)})" d="{src}"/></svg>\n')
fg("android-icon-foreground","#FFF",S); fg("android-icon-monochrome","#000",S)
open(f"{OUT}/android-icon-background.svg","w").write(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024" width="1024" height="1024"><rect width="1024" height="1024" fill="{ORANGE}"/></svg>\n')
fg("splash-icon",ORANGE,S,0.9)
