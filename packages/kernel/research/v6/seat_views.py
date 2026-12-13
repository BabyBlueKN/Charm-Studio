"""Annotated longitudinal sections cut through the upright proposal, in mm."""
from math import sin, radians, pi
from OCP.BRepTools import BRepTools_WireExplorer
from OCP.TopAbs import TopAbs_REVERSED
from PIL import Image, ImageDraw, ImageFont
from upright import C, U, baseline, build, spin, cq, OUT

angle = 68
ink, muted, contact = '#12354a', '#496675', '#bc3436'
pet, pla, air = '#b5e4e0', '#ffdda5', '#ffffff'
scale = 2
p = U
stamp = baseline(C)[0]
handle = build(p)[0]


def section(shape):
    cut = cq.Workplane('XZ').add(spin(shape,-angle)).section().val()
    for wire in cut.Wires():
        assert wire.IsClosed()
        loop = []
        walk = BRepTools_WireExplorer(wire.wrapped)
        while walk.More():
            e = cq.Edge(walk.Current())
            points = e.positions([0,1] if e.geomType()=='LINE' else [i/80 for i in range(81)])
            if e.wrapped.Orientation()==TopAbs_REVERSED:
                points.reverse()
            assert not loop or (loop[-1]-points[0]).Length < 1e-5
            loop.extend(points)
            walk.Next()
        yield [(a.x,a.z) for a in loop]


shapes = [(list(section(handle)),pet),(list(section(stamp)),pla)]


def pt(x,y):
    return round(x*scale),round(y*scale)


def line(points,color=ink,w=2):
    pen.line([pt(*v) for v in points],fill=color,width=w*scale,joint='curve')


def text(x,y,s,size=25,color=ink,bold=False,anchor='mm',bg=None):
    f = ImageFont.truetype('C:/Windows/Fonts/arial'+('bd' if bold else '')+'.ttf',size*scale)
    if bg:
        a,b,c,d = pen.textbbox(pt(x,y),s,font=f,anchor=anchor)
        pen.rounded_rectangle((a-12,b-8,c+12,d+8),6,fill=bg)
    pen.text(pt(x,y),s,font=f,anchor=anchor,fill=color)


def page(name,subtitle):
    global im,pen
    im = Image.new('RGB',pt(1600,900),air)
    pen = ImageDraw.Draw(im)
    text(54,51,name,39,ink,True,'lm')
    text(55,105,subtitle,24,muted,False,'lm')
    for x,label,color in [(1095,'Handle',pet),(1260,'Stamp',pla),(1415,'Contact',contact)]:
        pen.rectangle([pt(x,42),pt(x+25,62)],fill=color)
        text(x+36,53,label,22,ink,True,'lm')
    line([(54,144),(1546,144)],muted,1)


def view(rect,x0,z0,k):
    a,b,c,d = rect
    def xy(x,z):
        return (a+c)/2+(x-x0)*k,(b+d)/2-(z-z0)*k
    panel = Image.new('RGB',pt(c-a,d-b),air)
    g = ImageDraw.Draw(panel)
    for loops,color in shapes:
        for loop in loops:
            vertices = [pt(X-a,Y-b) for X,Y in (xy(x,z) for x,z in loop)]
            g.polygon(vertices,fill=color)
            g.line(vertices+[vertices[0]],ink,width=scale*2)
    im.paste(panel,pt(a,b))
    pen.rectangle([pt(a,b),pt(c,d)],outline='#bfd1d6',width=2)
    return xy


def dim(x1,x2,y,ref,label):
    for x in (x1,x2):
        line([(x,ref),(x,y+12 if y>ref else y-12)],muted,1)
        line([(x-7,y+7),(x+7,y-7)],ink,2)
    line([(x1,y),(x2,y)])
    text((x1+x2)/2,y-24,label,25,ink,True,bg=air)


def leader(points,label,color=ink):
    x,y = points[0]
    line(points,color,2)
    pen.ellipse([pt(x-5,y-5),pt(x+5,y+5)],fill=color)
    x,y = points[-1]
    text(x,y-21,label,24,color,True,'lm' if points[-2][0]<x else 'rm',air)


def save(name):
    im.resize((1600,900),Image.Resampling.LANCZOS).save(OUT/(name+'.png'))


if __name__=='__main__':
    r = p.opening/2
    a,b = r-p.rimClearance,r+p.bearingWidth
    page('01    Outer seat   /   V6 upright','Enlarged right edge of the mount. All dimensions in millimetres.')
    xy = view((54,172,1546,755),r+.03,.04,1110)
    X,Y = xy(r,0)
    A,B = xy(a,0)[0],xy(b,0)[0]
    line([(X,Y),(B,Y)],contact,8)
    dim(A,B,274,Y-10,f'{b-a:.2f} total step')
    dim(A,X,610,Y+9,f'{r-a:.2f}')
    dim(X,B,610,Y+9,f'{b-r:.2f}')
    text((A+X)/2,648,'Clearance',22,muted,True,bg=air)
    text((X+B)/2,648,'Bearing',22,contact,True,bg=air)
    leader([xy(b+.04,.24),(1240,317),(1275,317)],'45° bevel')
    leader([xy(b,.095),(1240,435),(1275,435)],'0.20 rise')
    leader([xy(r-.205,-.141),(371,476),(333,476)],'Open space')
    text(55,806,'The 0.20 mm ring rests on the stamp. The adjacent 0.15 mm stays clear of the recess wall.',28,ink,True,'lm')
    text(55,854,'Nominal axial gap at the red line is zero. Printed flatness and fit remain unverified.',23,muted,False,'lm')
    save('seat-edge')
    page('02    Assembly section   /   V6 upright','The section passes through the tapered catch at 68° from the grip axis. Dimensions in millimetres.')
    xy = view((54,170,1546,513),0,-.55,46)
    for sign in [-1,1]:
        line([xy(sign*r,0),xy(sign*b,0)],contact,6)
        q = (p.flats/2+p.clearance)/sin(radians(angle))
        z = (q-p.bossD/2)*p.depth/((p.bossD-p.rootD)/2)
        line([xy(sign*q,z),xy(sign*p.bossD/2,0)],contact,5)
    leader([xy(b-.1,0),(1416,240),(1436,240)],'Seat')
    leader([xy(-3.75,-.8),(476,250),(446,250)],'Taper contact')
    text(800,465,'1.50 backing below the recess',22,ink,True)
    text(54,552,'A    Lower edge of the skirt',27,ink,True,'lm')
    text(828,552,'B    Reverse cone and socket',27,ink,True,'lm')
    xy = view((54,581,772,824),9.25,-2.29,210)
    X,T = xy(8.42,-p.depth+p.endGap)
    L = xy(8.42,-p.depth)[1]
    line([(X,T-38),(X,L+38)])
    for y in (T,L):
        line([(X-7,y+7),(X+7,y-7)])
    text(X-22,(T+L)/2,'0.20',23,ink,True,'rm',air)
    xy = view((828,581,1546,824),3.85,-.85,96)
    line([xy(q,z),xy(p.bossD/2,0)],contact,6)
    leader([xy(3.72,-.86),(1030,698),(1010,698)],'29.25°')
    text(55,860,'Floor relief keeps the skirt from bottoming out.',23,muted,False,'lm')
    text(829,860,'The taper resists lift. Reverse rotation remains free.',23,muted,False,'lm')
    save('seat-section')
    page('03    Bearing ring   /   V6 upright','View from the rear with the handle removed. Red marks the nominal footprint of the flange.')
    def plan(shape,normal):
        return next(f for f in shape.Faces() if f.geomType()=='PLANE'
                    and abs(f.Center().z)<1e-6 and normal*f.normalAt().z>.999
                    and f.Area()>15)
    face = plan(stamp,1)
    seat = plan(handle,-1)
    ring = face.intersect(seat)
    assert abs(ring.Area()-pi*(b*b-r*r))<1e-5
    for shape,color in [(face,pla),(ring,contact)]:
        for wire in sorted(shape.Wires(),key=lambda w:-w.Length()):
            pts = [pt(404+23*v.x,516-23*v.y) for v in wire.positions([i/720 for i in range(721)])]
            pen.polygon(pts,color if wire.isSame(shape.Faces()[0].outerWire()) else air)
            pen.line(pts,ink if color==pla else contact,2)
    text(405,498,'Ø23.00',33,ink,True)
    text(405,544,'Recess opening',24,muted)
    leader([(404+23*b,516),(810,383),(923,383)],'Contact ring',contact)
    for i,(key,value) in enumerate([('Inside diameter',f'{2*r:.2f} mm'),('Outside diameter',f'{2*b:.2f} mm'),
                                    ('Radial width',f'{b-r:.2f} mm'),('Nominal area',f'{ring.Area():.2f} mm²')]):
        y=463+i*69
        text(926,y,key,25,muted,False,'lm')
        text(1510,y,value,26,ink,True,'rm')
        line([(926,y+33),(1510,y+33)],'#dce2e5',1)
    text(927,770,'Only the seating plane is shown.',23,muted,False,'lm')
    text(927,808,'The boss lies inside the opening.',23,muted,False,'lm')
    save('seat-ring')
