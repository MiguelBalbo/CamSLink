import math, os
OUT = "/Users/miguelbalbo/Documents/projetos/sw cam samsung/wb30f-app/assets/logo/concepts"
def P(cx,cy,r,a):  # angle deg, 0=right, positive = clockwise (svg y down)
    t=math.radians(a); return (round(cx+r*math.cos(t),2), round(cy+r*math.sin(t),2))
def arc_band(cx,cy,r,w,a0,a1):
    """filled band of stroke width w along circle r from a0 to a1 (clockwise), round caps"""
    ro, ri = r+w/2, r-w/2; c = w/2
    sweep = (a1-a0)%360; large = 1 if sweep>180 else 0
    o0,o1 = P(cx,cy,ro,a0),P(cx,cy,ro,a1); i1,i0 = P(cx,cy,ri,a1),P(cx,cy,ri,a0)
    return (f"M{o0[0]} {o0[1]} A{ro} {ro} 0 {large} 1 {o1[0]} {o1[1]} "
            f"A{c} {c} 0 0 1 {i1[0]} {i1[1]} A{ri} {ri} 0 {large} 0 {i0[0]} {i0[1]} "
            f"A{c} {c} 0 0 1 {o0[0]} {o0[1]} Z")
def circ(cx,cy,r, ccw=False):
    s = 0 if ccw else 1
    return f"M{cx+r} {cy} A{r} {r} 0 1 {s} {cx-r} {cy} A{r} {r} 0 1 {s} {cx+r} {cy} Z"
def svg(name, d, title, w=256, extra=""):
    open(f"{OUT}/{name}.svg","w").write(
f'''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {w} 256" width="{w}" height="256" role="img" aria-labelledby="t"><title id="t">{title}</title>
<path fill="#000" fill-rule="nonzero" d="{d}"/>{extra}</svg>
''')

# ---------- A: "S-Elo" — S de dois arcos, terminais em ponto (câmera → celular)
def concept_a(ver="v1"):
    r, w = 44, 34
    c1, c2 = (128, 128-r), (128, 128+r)
    arc_end, dot_at = -78, -14
    top = arc_band(c1[0],c1[1],r,w,90,360+arc_end)
    bot = arc_band(c2[0],c2[1],r,w,270,180+arc_end)
    t1 = P(c1[0],c1[1],r,dot_at); t2 = P(c2[0],c2[1],r,180+dot_at)
    dots = circ(t1[0],t1[1],w/2) + circ(t2[0],t2[1],w/2)
    return top+bot+dots

# ---------- B: "Lente C" — anel de lente aberto à direita (C de Cam) que transmite pela abertura
def concept_b(ver="v1"):
    cx, cy = 108, 128
    ring = arc_band(cx,cy,64,28,40,320)          # C, opening on the right (-40..40)
    wave = arc_band(cx,cy,108,28,-32,32)          # signal arc beyond the opening
    dot = circ(cx,cy,22)
    return ring+wave+dot

# ---------- C: "Câmera que transmite" — corpo + lente; as ondas substituem a "corcunda"
def concept_c(ver="v1"):
    cx, cy = 128, 158
    body = "M24 126 Q24 98 52 98 L204 98 Q232 98 232 126 L232 190 Q232 218 204 218 L52 218 Q24 218 24 190 Z"
    lens_hole = circ(cx,cy,44, ccw=True)
    lens = circ(cx,cy,22)
    a1 = arc_band(cx,cy,88,20,-116,-64)
    a2 = arc_band(cx,cy,120,20,-111,-69)
    return body+lens_hole+lens+a1+a2

for n,f,t in [("a-symbol",concept_a,"Cam S-Link — S-Elo"),("b-symbol",concept_b,"Cam S-Link — Lente C"),("c-symbol",concept_c,"Cam S-Link — Câmera que transmite")]:
    svg(n,f(),t)
