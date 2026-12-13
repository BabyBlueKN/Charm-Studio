"""CAD-only review sheet for the conical mount."""
from conical import C, build
from model import OUT,spin,box
from draw import Image,ImageDraw,ImageFont
from shaded import bg,teal,gold,render
s,h,boss=build(C)
sheet=Image.new('RGB',(1680,1040),'white')
draw=ImageDraw.Draw(sheet)
def label(x,y,s,n,b=False,c='#173546'):
    draw.text((x,y),s,font=ImageFont.truetype('C:/Windows/Fonts/arial'+('bd' if b else '')+'.ttf',n),fill=c)

label(54,36,'V6   /   Reverse-tapered boss',45,True)
label(1185,52,'CAD STUDY    /    2.50 mm deep',24,True,'#097577')
# Show the uncut taper along the axis perpendicular to the two flats.
def half(obj,extra=0):
    return spin(obj,-C.insert-extra).cut(box(-30,30,-30,0,-10,30))

for x,y,w,hh,items,eye,span,ctr in [
 (48,124,780,420,[(spin(boss,-45),gold)],(.38,-1,.41),12,(0,0,-1.2)),
 (848,124,780,420,[(spin(s,-45),gold)],(.29,-1,.64),26,(0,0,-1)),
 (48,562,780,390,[(half(s),gold)],(0,-1,0),15,(0,0,-1.7)),
 (848,562,780,390,[(half(s,12),gold),(half(h,12),teal)],(0,-1,0),15,(0,0,-1.7))]:
    sheet.paste(render(items,eye,span,ctr,(w,hh)),(x,y))
label(67,139,'Boss detail',24,True)
draw.rectangle((858,132,1206,171), fill=bg)
label(871,139,'Inside the circular recess',24,True)
label(68,579,'Section through the wide axis',24,True)
label(871,579,'Seated section   /   12° off axis',24,True,'white')
label(54,970,'Ø8.40 mm at the top    /    Ø5.60 mm at the root    /    5.40 mm across flats',26,True)
label(1310,970,'Nominal fit only',25,False,'#435c68')
sheet.save(OUT/'cone.png')
