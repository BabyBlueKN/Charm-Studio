"""CAD-only review sheet for the conical mount."""
from conical import C, build
from model import OUT,spin,box
from draw import unit,Image,ImageDraw,ImageFont,np
from scipy.ndimage import gaussian_filter,maximum_filter,minimum_filter
s,h,boss=build(C)
bg=(242,245,246)
teal=(28,154,157)
gold=(225,164,91)
def geometry(shape):
    v,f=shape.tessellate(.004,.06)
    return np.array([p.toTuple() for p in v]),np.array(f)
def render(items,eye,span,center,size):
    W,H=np.array(size)*2
    z=unit(eye)
    x=unit(np.cross((0,0,1),z))
    M=np.array([x,np.cross(x,z),z]).T
    scale=W/span
    D=np.full((H,W),-1e4,np.float32)
    rgb=np.zeros((H,W,3),np.float32)
    for obj,col in items:
        v,f=geometry(obj)
        pts=(v-center)@M*scale+[W/2,H/2,0]
        for a,b,c in pts[f]:
            u,v=b-a,c-a
            normal=np.cross(u,v)
            if normal[2]>=-1e-8:continue
            x0,y0=np.maximum(0,np.minimum(np.minimum(a,b),c)[:2].astype(int))
            x1,y1=np.minimum([W,H],np.maximum(np.maximum(a,b),c)[:2].astype(int)+1)
            if x1<=x0 or y1<=y0:continue
            Y,X=np.ogrid[y0:y1,x0:x1]
            i=((X-a[0])*v[1]-(Y-a[1])*v[0])/normal[2]
            j=((Y-a[1])*u[0]-(X-a[0])*u[1])/normal[2]
            dep=D[y0:y1,x0:x1]
            d=a[2]+i*u[2]+j*v[2]
            mask=(i>=-1e-7)&(j>=-1e-7)&(i+j<=1.0000001)&(d>dep)
            dep[mask]=d[mask]
            n=-unit(normal)
            l=max(0,n@unit((-.52,-.86,.36)))
            r=max(0,n@unit((.76,-.4,-.25)))
            spec=max(0,n@unit((-.45,-.72,.95)))**20
            rgb[y0:y1,x0:x1][mask]=np.array(col)*(.45+.67*l+.29*r)+[7,10,15]+spec*38+max(0,1-n[2])**4*17
    fg=D>-9999
    shade=np.zeros_like(D)
    for radius in [.18,.48,1.25,2.8]:
        for angle in np.arange(8)*np.pi/4:
            offset=np.rint(radius*scale*np.array([np.cos(angle),np.sin(angle)])).astype(int)
            dz=np.roll(D,offset,(0,1))-D
            shade+=np.clip(dz/(radius*scale)-.15,0,1)*np.exp(-np.abs(dz)/(scale*6))
    rgb*=np.exp(-shade[:,:,None]*.039)
    rim=(maximum_filter(D,3)-minimum_filter(D,3)>12)&fg
    rgb[rim]*=.76
    shadow=gaussian_filter(np.roll(fg.astype(np.float32),(round(scale*.75),round(scale*.4)),(0,1)),scale*.49)
    rgb[~fg]=np.array(bg)*(1-.19*shadow[~fg,None])
    return Image.fromarray(np.clip(rgb,0,255).astype('uint8')).resize(size,Image.Resampling.LANCZOS)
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
