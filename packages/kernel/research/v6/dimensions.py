"""Dimensioned projections. Witness points in model coordinates, millimetres."""
from model import *
import draw as d


def drawing(i,items,eye,center,scale):
    x,y = 60+852*(i%2),198+590*(i//2)
    d.sheet.paste(d.view(items,eye,826/scale,center,(826,568)),(x,y))

    def dim(start,end,offset,text,vertical=False):
        def xy(a,b):
            return x+413+a*scale,y+284-b*scale
        a,b = start,end
        if vertical:
            m,n = (offset,a[1]),(offset,b[1])
        else:
            m,n = (a[0],offset),(b[0],offset)
        for p,q in [(a,m),(b,n),(m,n)]:
            d.draw.line([xy(*p),xy(*q)],fill=d.INK,width=2)
        for p in [m,n]:
            X,Y = xy(*p)
            d.draw.line([(X-7,Y+7),(X+7,Y-7)],fill=d.INK,width=3)
        X,Y = xy((m[0]+n[0])/2,(m[1]+n[1])/2)
        if vertical:
            X += 12
        else:
            X -= 6*len(text)
            Y -= 34
        d.label(X,Y,text,22,d.INK,True)
    return dim


if __name__=="__main__":
    d.page("06","Critical sections   /   dimensions in millimetres",
           "Free dimensions unless marked locked. Orthographic witness points reference the rear seat, not a mesh measurement.")
    s,h = stamp(P),handle(P)
    a = drawing(0,[(s,d.PLA)],d.TOP,O,15)
    a((-14,14),(14,14),16,"28.00")
    a((-3,0),(3,0),-16.5,"Ø6.00")
    a((14,-14),(14,14),17,"28.00",True)
    b = drawing(1,[(h,d.PET)],d.FRONT,(0,0,8),21)
    b((-7.35,9.8),(7.35,9.8),11.4,"14.70")
    b((-12.5,-8),(12.5,-8),-12.5,"25.00")
    b((7.35,-5.2),(7.35,9.8),13.5,"15.00",True)
    b((-2,2.3),(2,2.3),6.1,"Ø4")
    k = handle(P,True,P.preload)
    items = [(d.section(s),d.PLA),(d.section(k),d.PET)]

    c = drawing(2,items,d.SIDE,(0,0,-.5),39)
    c((-4.9,.5),(4.9,.5),-5,"Ø9.80")
    c((-9,-3.5),(-8.5,.5),-9.25,"4.00",True)
    c((4.9,-1.68),(4.9,.5),6.1,"2.18",True)
    e = drawing(3,items,d.SIDE,(0,10,-1),104)
    lip = ramp(P)[-1][1]
    bottom = 1-lip-P.toe
    e((1.7,bottom),(1.7,1-lip),2.4,f"{P.toe:.2f}",True)
    e((1.9,-1.4),(2,1),3.05,"2.40",True)
    e((0,1-lip),(0,1),-.95,f"{lip:.2f}",True)
    e((-1.75,bottom),(1.7,bottom),-2.25,"3.45 locked")
    d.save("dimensions")
