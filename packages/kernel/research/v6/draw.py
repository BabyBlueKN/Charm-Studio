"""Review sheets. Orthographic rasterization of in-memory OCCT faces only."""
from model import *
from PIL import Image, ImageDraw, ImageFont
import numpy as np
from scipy.ndimage import maximum_filter, minimum_filter

INK = "#142e42"
TEAL = "#007a7b"
PLA = [232,171,86]
PET = [40,161,166]
ISO = (.57,-1,.76)
TOP = (0,0,1)
FRONT = (0,-1,0)
SIDE = (1,0,0)
BG = (244,247,248)


def unit(v):
    return np.array(v)/np.linalg.norm(v)


def view(items,eye,span,center,size):
    W,H = np.array(size)*2
    z = unit(eye)
    x = unit(np.cross((0,1,0) if abs(z[2])==1 else TOP,z))
    matrix = np.array([x,np.cross(x,z),z]).T
    depth = np.full((H,W),-1e5)
    rgb = np.full((H,W,3),BG,dtype=np.uint8)
    for shape,col in items:
        v,f = shape.tessellate(.008,.10)
        pts = (np.array([q.toTuple() for q in v])-center)@matrix*(W/span)+[W/2,H/2,0]
        for a,b,c in pts[f]:
            u,v = b-a,c-a
            normal = np.cross(u,v)
            if normal[2]>=-1e-8:
                continue
            x0,y0 = np.maximum(0,np.minimum(np.minimum(a,b),c)[:2].astype(int))
            x1,y1 = np.minimum([W,H],np.maximum(np.maximum(a,b),c)[:2].astype(int)+1)
            if x1<=x0 or y1<=y0:
                continue
            Y,X = np.ogrid[y0:y1,x0:x1]
            i = ((X-a[0])*v[1]-(Y-a[1])*v[0])/normal[2]
            j = ((Y-a[1])*u[0]-(X-a[0])*u[1])/normal[2]
            D = depth[y0:y1,x0:x1]
            d = a[2]+i*u[2]+j*v[2]
            mask = (i>=-1e-7)&(j>=-1e-7)&(i+j<=1.0000001)&(d>D)
            D[mask] = d[mask]
            light = max(0,unit(normal)@unit((.38,.6,-.76)))
            rgb[y0:y1,x0:x1][mask] = np.clip(np.array(col)*(.48+.68*light),0,255)
    edge = (maximum_filter(depth,3)-minimum_filter(depth,3)>7)&(depth>-1e4)
    rgb[edge] = rgb[edge]*.52
    return Image.fromarray(rgb).resize(size,Image.Resampling.LANCZOS)


def label(x,y,s,n=24,color=INK,bold=False):
    font = ImageFont.truetype("C:/Windows/Fonts/"+("arialbd" if bold else "arial")+".ttf",n)
    draw.text((x,y),s,font=font,fill=color)


def page(i,title,subtitle):
    global sheet,draw
    sheet = Image.new("RGB",(1800,1460),"white")
    draw = ImageDraw.Draw(sheet)
    label(60,32,"CHARM    /    MECHANICAL DEVELOPMENT                                      V6    •    "+i+"     /     DESIGN REVIEW      +      mm",23,TEAL,True)
    label(56,76,title,48,INK,True)
    label(60,143,subtitle,25)
    label(60,1402,"PETG    /    teal                 PLA Basic    /    amber                    CAD only     •     no slicing or physical qualification",23,TEAL,True)


def panel(i,name,desc,items,eye=ISO,span=48,center=(0,0,5)):
    x,y = 60+(i%2)*852,210+(i//2)*590
    sheet.paste(view(items,eye,span,center,(826,458)),(x,y))
    label(x,y+470,name,28,INK,True)
    label(x,y+509,desc,22)


def save(name):
    sheet.save(OUT/(name+".png"))
    print(name,flush=True)


def section(s):
    return s.cut(box(0,50,-50,50,-10,40))


if __name__=="__main__":
    p = P
    s,h,k = stamp(p),handle(p),handle(p,True,p.preload)
    pla = (s,PLA)
    page("01","Insert at 45°   /   turn clockwise to the stop",
         "Viewed from the rear. Artwork up follows +Y, towards the top of the plan views. Reverse the turn before lifting.")
    panel(0,"01    Align the four windows","Axial separation shown for inspection.",[pla,(spin(h,45).translate((0,0,9)),PET)],ISO,80,(0,0,10))
    panel(1,"02    Lower to the seat","Free entry at +45° for a horizontal finish.",[pla,(spin(h,45),PET)],TOP,70,O)
    panel(2,"03    Horizontal   /   default","0° locked. Equivalent index at 180°.",[pla,(k,PET)],TOP,56,O)
    panel(3,"04    Vertical   /   same parts","Start at 135° and finish at 90° or repeat at +180°.",[pla,(spin(k,90),PET)],TOP,56,O)
    save("operation")
    page("02","Load paths   /   four outer catches, one central pilot",
         "Locked views use displaced feet with rigid arms for clearance review. They do not show a solved elastic shape.")
    panel(0,"Assembled   /   28 × 28 × 4 test backing","25 square envelope. Shoulder at Z +2.80. Grip rises 15.",[pla,(k,PET)],ISO,60,(0,0,5))
    panel(1,"Underside   /   free state","Ø9.20 sleeve, Ø6.40 bore. Four 18° toes at R8.25–11.70.",[(h,PET)],(.45,-1,-1.4),53,(0,0,2))
    cross = [(section(s),PLA),(section(k),PET)]
    panel(2,"Axial section   /   X = 0","Ø6 boss, 2.18 high. Tip and sleeve floor gaps both 0.30.",cross,SIDE,31,(0,0,1))
    lip = ramp(p)[-1][1]
    panel(3,"Capture detail   /   +Y",f"{lip:.2f} lip at lock. Toe {p.toe:.2f}. Floor gap {p.depth-lip-p.toe:.2f} at lock.",cross,SIDE,9,(0,9.5,-.45))
    save("section")
    page("03","Track geometry   /   clockwise travel to the right",
         f"The locking lip deepens to {lip+p.detent:.2f} then returns to {lip:.2f}. Reverse motion must cross the crest before the toe can exit.")
    panel(0,"Stamp rear   /   tool faces","R4.90 moat. Four R8.05–11.90 tracks. Cut depth 2.40.",[pla],TOP,55,O)
    cut = s.cut(box(-50,50,10.3,50,-10,10))
    panel(1,"Tangential section   /   Y = 10.30","View from +Y reverses travel. Crest X −2.15, land X −1.85.",[(cut,PLA)],(0,1,.05),11,(-2,10.3,-1.5))
    panel(2,"Detail   /   entry window and lip","22° opening. Stem slot ends at R10.00. Stop at −9°.",[pla],(-.3,-1,.54),14,(-3.5,9,-.8))
    panel(3,"Grip elevation   /   free state","Width 14.70. Ø4 through, center 7.50 above shoulder.",[(h,PET)],FRONT,40,(0,0,8))
    save("track")
    base,slide = split(p)
    button = handle(p,False)
    flip = lambda obj: obj.rotate(O,(1,0,0),180)
    side = lambda obj: obj.rotate(O,(0,1,0),-90)
    page("04","Build directions   /   support risks",
         "Printer Z is up. Each panel shows a candidate orientation. The grip-free test button isolates the locking mechanism.")
    panel(0,"X2D   /   rear down","First layer includes the boss. Inspect pocket closure.",[(flip(s),PLA)],(.7,-1,-.55),52,(0,0,2))
    panel(1,"A1   /   test button, flat top down","Preferred first trial. Check toe ledges and sleeve bore.",[(flip(button),PET)],ISO,46,O)
    panel(2,"A1   /   one piece, sideways","Offset bed edge leaves the grip and returning arm at risk.",[(side(h),PET)],ISO,57,(-6,0,0))
    panel(3,"A1   /   one piece, feet down","Long unsupported outer anchors. Hold full prototype.",[(h,PET)],ISO,58,(0,0,5))
    save("build")
    page("05","Fallback   /   separate slide and mounting base",
         "The diagonal route avoids the spring tip which blocked the first straight slide. This rail lacks positive anti-slide retention.")
    panel(0,"Alternative D   /   exploded","Slide from the +X, +Y corner before installation.",[(base,PET),(slide.translate((10,10,5)),PET)],ISO,60,(3,3,8))
    panel(1,"Rail   /   blind stop","4.00 throat at stop, depth 1.35. Grip sole 1.20.",[(base,PET)],TOP,50,O)
    panel(2,"Base   /   rail mouth down","Inspect the bridge over the female dovetail.",[(flip(base),PET)],ISO,48,O)
    panel(3,"Grip   /   side down","Flat edge down. Inspect diagonal tongue start and bore.",[(side(slide),PET)],ISO,40,(-9,0,0))
    save("fallback")
