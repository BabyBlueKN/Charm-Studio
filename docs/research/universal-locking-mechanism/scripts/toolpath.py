"""Draws what the slicer really lays down around one spring of coupon 1 (ring 2), from the sliced G-code. Writes figures/coupon1-toolpath.png.

    <python with matplotlib> docs/research/universal-locking-mechanism/scripts/toolpath.py     after slice-coupon.ts, from the repository root
"""
import zipfile,re,sys
import matplotlib; matplotlib.use("Agg"); import matplotlib.pyplot as plt
z=zipfile.ZipFile('tools/validate/out/lock-coupon/sliced/sliced.gcode.3mf')
g=z.read('Metadata/plate_1.gcode').decode()
x=y=0;h=0;w=.42;cur=None;L={};typ='';ab=True
for l in g.splitlines():
    if l.startswith('; Z_HEIGHT:'): h=float(l.split(':')[1]); continue
    if l.startswith('; LINE_WIDTH:'): w=float(l.split(':')[1]); continue
    if l.startswith('; FEATURE:'): typ=l.split(':')[1].strip(); continue
    if l[:3] in('G1 ','G0 ','G2 ','G3 '):
        d=dict((a[0],float(a[1:])) for a in l.split(';')[0].split()[1:] if re.match(r'[XYEIJ]-?[\d.]+$',a))
        nx,ny=d.get('X',x),d.get('Y',y)
        if d.get('E',0)>0 and ('X' in d or 'Y' in d):
            if l[1] in '23':
                import math
                cx,cy=x+d.get('I',0),y+d.get('J',0);a0=math.atan2(y-cy,x-cx);a1=math.atan2(ny-cy,nx-cx);r=math.hypot(x-cx,y-cy)
                if l[1]=='3' and a1<=a0:a1+=2*math.pi
                if l[1]=='2' and a1>=a0:a1-=2*math.pi
                P=[(cx+r*math.cos(a0+(a1-a0)*i/16),cy+r*math.sin(a0+(a1-a0)*i/16)) for i in range(17)]
            else:P=[(x,y),(nx,ny)]
            L.setdefault(round(h,2),[]).append((P,w,typ))
        x,y=nx,ny
hs=sorted(L);print(len(hs),hs[:4],hs[-1],{t for h in hs for _,_,t in L[h]})
# ring 2: plate centre + (29,29); site 1 at angle 0
cx,cy=128+29+20,128+29
fig,ax=plt.subplots(1,4,figsize=(20,7))
for a,want in zip(ax,(.2,.52,1.64,3.56)):
    k=min(hs,key=lambda q:abs(q-want));a.set_title(f'{k} mm above the bed')
    a.set_xlim(cx-5,cx+9);a.set_ylim(cy-6,cy+18);a.set_aspect('equal')
    fig.canvas.draw();s=a.get_window_extent().width/14*72/fig.dpi
    for P,w,t in L[k]:
        a.plot(*zip(*P),lw=w*s,solid_capstyle='round',color={'Outer wall':'tab:red','Inner wall':'tab:orange','Bridge':'tab:blue'}.get(t,'tab:green'),alpha=.75)
fig.tight_layout();fig.savefig('docs/research/universal-locking-mechanism/figures/coupon1-toolpath.png',dpi=70)
