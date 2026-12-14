"""Review only. Nominal CAD contact, not sliced paths."""
from conical import C, build
from model import box, O, OUT
import draw as d
from PIL import Image, ImageDraw

_, handle, _ = build(C)
length = C.depth-C.endGap
standing = handle.translate((0,0,length))
side = handle.rotate(O,(0,1,0),-90).translate((6,0,C.seatR))


def bed_area(part):
    return sum(f.Area() for f in part.Faces() if f.geomType()=="PLANE"
               and abs(f.Center().z)<1e-6 and f.normalAt().z<-.999)


area = bed_area(standing)
assert area > 0 and bed_area(side)==0
height = standing.BoundingBox().zlen
gap = C.seatR-C.hub
lip = C.seatR-C.opening/2+C.clearance
roof = C.bossD+2*C.clearance
print(area,height,gap,lip,roof)
assert abs(height-18.95)<1e-5 and abs(gap-5.4)<1e-6
assert abs(lip-1.55)<1e-6 and abs(roof-9)<1e-6

bed = (box(-16,16,-16,16,-.7,0),[146,163,177])
d.sheet = Image.new('RGB',(1600,970),'white')
d.draw = ImageDraw.Draw(d.sheet)
d.label(44,32,'V6   /   Handle print orientation',46,d.INK,True)
d.label(1170,51,'CAD ONLY    /    UNSLICED',23,d.TEAL,True)
for x,part,eye,span,center in [
        (44, standing, (.43,-1,.38),46,(0,0,6.5)),
        (810, side, (.6,-1,.32),48,(0,0,10))]:
    d.sheet.paste(d.view([(part,d.PET),bed],eye,span,center,(746,518)),(x,109))
d.label(44,648,'A    Socket down   /   first trial',29,d.TEAL,True)
d.label(44,698,f'Flat ring on bed   •   {area:.0f} mm² contact   •   {height:.2f} mm high',23)
d.label(810,648,'B    Sideways   /   unsuitable as drawn',29,d.INK,True)
d.label(810,698,f'Round rim touches along a line. Grip starts {gap:.2f} mm up.',23)
cut = standing.cut(box(-20,20,-20,0,-1,30))
d.sheet.paste(d.view([(cut,d.PET),bed],(0,-1,0),29,(0,0,2.55),(746,155)),(44,770))
d.label(810,782,'A    Center section through the socket',26,d.INK,True)
d.label(810,831,f'Check the {roof:.2f} mm socket roof and the {lip:.2f} mm',24)
d.label(810,867,'unsupported flange step before printing.',24)
d.sheet.save(OUT/'cone-print.png')
