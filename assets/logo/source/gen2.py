import math, sys
sys.path.insert(0,'.')
exec(open('gen.py').read().split('# ---------- A')[0])
def rrect(x,y,w,h,r,ccw=False):
    pts = (f"M{x+r} {y} H{x+w-r} A{r} {r} 0 0 1 {x+w} {y+r} V{y+h-r} A{r} {r} 0 0 1 {x+w-r} {y+h} "
           f"H{x+r} A{r} {r} 0 0 1 {x} {y+h-r} V{y+r} A{r} {r} 0 0 1 {x+r} {y} Z")
    if not ccw: return pts
    return (f"M{x+r} {y} A{r} {r} 0 0 0 {x} {y+r} V{y+h-r} A{r} {r} 0 0 0 {x+r} {y+h} H{x+w-r} "
            f"A{r} {r} 0 0 0 {x+w} {y+h-r} V{y+r} A{r} {r} 0 0 0 {x+w-r} {y} Z")
def write(name,title,paths,dy=0):
    body="\n".join(f'<path fill="#000" fill-rule="{rule}" d="{d}"/>' for d,rule in paths)
    open(f"{OUT}/{name}.svg","w").write(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256" width="256" height="256" role="img" aria-labelledby="t"><title id="t">{title}</title>\n<g transform="translate(0 {dy})">{body}</g>\n</svg>\n')

# C2 Lente-sinal: a lente é o próprio símbolo de Wi-Fi
def c2():
    cx,cy=128,160
    body = rrect(24,96,208,128,28) + "M96 100 V90 Q96 76 110 76 H146 Q160 76 160 90 V100 Z"
    hole = circ(cx,cy,54,ccw=True)
    ox,oy=128,184
    sig = circ(ox,oy,13)+arc_band(ox,oy,32,15,-135,-45)+arc_band(ox,oy,56,15,-130,-50)
    return [(body+hole,"nonzero"),(sig,"nonzero")]
# C3 Monolinha: câmera em contorno; uma única onda faz o papel da corcunda
def c3():
    cx,cy=128,162
    body = rrect(24,100,208,124,30)+rrect(42,118,172,88,14,ccw=True)
    lens = circ(cx,cy,34)+circ(cx,cy,17,ccw=True)
    wave = arc_band(cx,cy,100,20,-117,-63)
    return [(body,"nonzero"),(lens,"nonzero"),(wave,"nonzero")]
# C4 Lente C: a lente aberta (C de Cam) emite sinal, recortada no corpo
def c4():
    cx,cy=118,162
    body = rrect(20,96,216,132,28) + "M52 96 V92 Q52 78 66 78 H98 Q112 78 112 92 V96 Z"
    neg = arc_band(cx,cy,38,20,40,320)+circ(cx,cy,13)+arc_band(cx,cy,72,20,-34,34)
    return [(body+neg,"evenodd")]
# C6 Celular-visor: o celular, à frente da câmera, mostra a lente na tela
def c6():
    body = "M46 96 H130 V220 H46 A26 26 0 0 1 20 194 V122 A26 26 0 0 1 46 96 Z" + "M44 96 V90 Q44 76 58 76 H90 Q104 76 104 90 V96 Z"
    lensbody = circ(76,158,34,ccw=True)+circ(76,158,16)
    phone = rrect(144,40,92,176,18)+rrect(158,58,64,124,6,ccw=True)
    lens = circ(190,120,24)+circ(190,120,11,ccw=True)
    return [(body+lensbody,"nonzero"),(phone+lens,"nonzero")]
for n,f,t in [("c2-symbol",c2,"Lente-sinal"),("c3-symbol",c3,"Monolinha"),("c4-symbol",c4,"Lente C na câmera"),("c6-symbol",c6,"Celular-visor")]:
    write(n,"Cam S-Link — "+t,f(),{"c2-symbol":-24,"c3-symbol":-12,"c4-symbol":-27,"c6-symbol":-2}[n])
