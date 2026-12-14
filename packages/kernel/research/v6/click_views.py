"""Review the free, running and indexed positions of the dimple concept."""
from click_fit import stamp, body, spin, assembly, cq
from click_motion import P, stroke
from upright_view import sheet,teal,gold
import seat_views as v
from seat_views import page, view, line, leader, text, contact, ink, muted, save, dim

p = P
s,boss = stamp(p)
core = body(p)
handle = assembly(core,p,0.)
locked = assembly(core,p,p.bias)
seat = p.opening/2


def plan(part,z):
    cut = cq.Workplane('XY',origin=(0,0,z)).add(part).section().val()
    for face in cut.Faces():
        for wire in [face.outerWire()]+face.innerWires():
            pts = wire.positions([i/1200 for i in range(1201)])
            yield ([(a.x,a.y) for a in pts],v.pet if wire.isSame(face.outerWire()) else v.air)


def frame(t):
    u = stroke(p,t)
    moving = assembly(core,p,u) if u else handle
    # Fix the grip frame and rotate the stamp by the inverse transform.
    z = p.pointZ+.0001
    v.shapes = [([outline],fill) for outline,fill in plan(moving,z)]
    v.shapes += [([outline],v.pla) for outline,_ in plan(spin(boss,t-45),z)]


page('01    Reversible dimple lock','Top sections through the pads. The grip stays fixed in these views to show relative movement.')
for i,(a,title) in enumerate([(0,'Enter at 45°'),(36,'Springs move apart'),(45,'Pads drop into the pockets')]):
    frame(a)
    x = 54+505*i
    xy = view((x,182,x+480,584),0,0,22)
    text(x,628,title,27,ink,True,'lm')
    text(x,674,f'{stroke(p,a):.3f} mm outward flex per side',22,muted,False,'lm')
    if a==45:
        for y in [-1,1]:
            X,Y = xy(0,y*(p.bossD/2+p.pointZ*(p.bossD-p.rootD)/(2*p.depth)-p.drop))
            v.pen.ellipse([v.pt(X-12,Y-12),v.pt(X+12,Y+12)],outline=contact,width=5)
text(55,765,'Clockwise to horizontal   /   counterclockwise to vertical',32,ink,True,'lm')
text(55,824,'To remove, reverse the turn to the entry diagonal and lift. The spring shapes are modeled estimates.',24,muted,False,'lm')
save('click-path')

v.angle=90
v.shapes=[(list(v.section(locked)),v.pet),(list(v.section(s)),v.pla)]
page('02    Preload and flush seating','The two PETG pads press against the sloped boss. The outer rim sets the height of the grip.')
xy=view((54,172,1546,480),0,-.08,40)
for sign in [-1,1]:
    line([xy(sign*seat,0),xy(sign*(seat+p.land),0)],contact,6)
    x = p.bossD/2+p.pointZ*(p.bossD-p.rootD)/(2*p.depth)-p.drop
    X,Y = xy(sign*x,p.pointZ)
    v.pen.ellipse([v.pt(X-6,Y-6),v.pt(X+6,Y+6)],fill=contact)
text(54,525,'A    Rounded pad in a sloping pocket',26,ink,True,'lm')
text(817,525,'B    Flat rim, concealed clearance',26,ink,True,'lm')
xy=view((54,566,780,829),4.1,-1.36,166)
leader([xy(x,p.pointZ),(518,665),(569,665)],'Contact',contact)
xy=view((817,566,1546,829),seat,-.025,422)
line([xy(seat,0),xy(seat+p.land,0)],contact,8)
dim(xy(seat-p.outerGap,0)[0],xy(seat,0)[0],759,xy(seat,0)[1],'0.15')
dim(xy(seat,0)[0],xy(seat+p.land,0)[0],626,xy(seat,0)[1],'0.16')
text(55,864,'Two active pads share the axial load.',23,muted,False,'lm')
text(818,864,'0.15 mm radial gap and 0.16 mm seating width.',23,muted,False,'lm')
save('click-section')

sheet("D1","V6   /   Two springs, four positions",
      "One PETG handle and one PLA test backing. No added hardware. CAD proposal pending print checks.", "click",[
      ("Seated   /   horizontal","Ø29.92 mm base. The straight outer edge closes against the rear.",
       [(locked,teal),(s,gold)],(.6,-1,.48),64,(0,0,5)),
      ("Underside   /   free position","The rounded pads face each other across the socket.",
       [(handle,teal)],(.12,-.56,-1.45),57,(0,0,1)),
      ("Boss detail   /   isolated","Four shallow scallops run down the tapered sides.",
       [(spin(boss,-12),gold)],(.08,-1,-1.4),20,(0,0,-1.1)),
      ("Diagonal entry","Insert with the pads aligned to the two flats.",
       [(spin(handle,45).translate((0,0,12)),teal),(s,gold)],(.2,-1,.47),84,(0,0,11))])
