"""Comparative CAD sections and orthographic views of the hidden bearing."""
from flush import F, build
from model import box,spin
from upright_view import sheet,teal,gold
import seat_views as v
from seat_views import page, view, line, leader, text, contact, ink, muted, save, dim

s,h,_,_=build(F)
R = F.opening/2
old = v.shapes
new = [(list(v.section(h)),v.pet),(list(v.section(s)),v.pla)]


def band(xy,sign=1):
    line([xy(sign*R,0),xy(sign*(R-F.seatDepth),-F.seatDepth)],contact,6)


page('01    Flush seat   /   V6','Same scale, same stamp surface. The red line marks the outer seating contact.')
for i,(parts,title,note) in enumerate([
        (old,'Previous   /   exposed bevel','The flange extends over an open wedge.'),
        (new,'Revised   /   buried bevel','The outside wall meets the stamp at 90°.')]):
    x=54+i*760
    text(x,193,title,30,ink,True,'lm')
    v.shapes=parts
    xy=view((x,236,x+732,716),R+.20,.13,167)
    if i==0:
        line([xy(R,0),xy(R+v.p.bearingWidth,0)],contact,6)
        leader([xy(12.27,.31),(647,345),(696,345)],'Gap')
    else:
        band(xy)
        leader([xy(R,0),(1295,334),(1342,334)],'Flush edge')
        leader([xy(10.94,-.56),(1077,441),(1021,441)],'45° seat',contact)
    text(x,764,note,25,ink,True,'lm')
text(55,844,'Nominal CAD fit   /   Ø23.00 mm at the seam   /   1.00 mm radial bearing width   /   no external shelf',26,muted,False,'lm')
save('flush-compare')

page('02    Inside the recess','Section through the assembled handle and test backing. All dimensions in millimetres.')
xy=view((54,175,1546,493),0,-.75,46)
for sign in [-1,1]:
    band(xy,sign)
leader([xy(11.5,0),(1400,244),(1440,244)],'Seam')
text(800,428,'1.50 remaining backing',21,ink,True)
text(54,534,'A    Hidden bearing surface',27,ink,True,'lm')
text(815,534,'B    Clearance below the seat',27,ink,True,'lm')
xy=view((54,568,780,838),11,-.47,173)
band(xy)
x1,y1=xy(10.5,-1)
x2,y2=xy(11.5,0)
dim(x1,x2,604,y2,'1.00')
leader([xy(11,-.5),(540,746),(588,746)],'45°',contact)
xy=view((814,568,1546,838),9.4,-2.1,245)
Y=xy(9.2,-2.3)[1]
dim(xy(9.2,0)[0],xy(9.46,0)[0],647,Y,'0.26')
x,y=xy(8.65,-2.3)
y2=xy(8.65,-2.5)[1]
line([(x,y-25),(x,y2+25)])
for z in [y,y2]:
    line([(x-6,z+6),(x+6,z-6)])
text(x-12,(y+y2)/2,'0.20',22,ink,True,'rm',v.air)
text(55,866,'The contact band ends 1.00 below the rear surface.',22,muted,False,'lm')
text(815,866,'The skirt clears both the side wall and the floor.',22,muted,False,'lm')
save('flush-section')

bed=box(-16,16,-16,16,-3,-F.depth+F.endGap)
sheet("F1","V6   /   Concealed seat",
      "The handle wall is vertical above the backing. The 45° seat is inside the recess.",
      "flush",[
      ("Installed   /   horizontal","The base ends at the Ø23 mm recess mouth.",
       [(h,teal),(s,gold)],(.55,-1,.42),56,(0,0,3.7)),
      ("Edge detail","No exposed bevel or overhanging flange.",
       [(h,teal),(s,gold)],(.2,-1,.22),18,(1,-11,.45)),
      ("Diagonal entry","The Ø8.40 reverse cone retains its two flats.",
       [(spin(h,45).translate((0,0,9)),teal),(s,gold)],(.22,-1,.55),75,(0,0,8.7)),
      ("Upright build   /   socket down","No removable supports modeled. Slicing is pending.",
       [(h,teal),(bed,[158,172,181])],(.55,-1,.36),55,(0,0,4.5))])
