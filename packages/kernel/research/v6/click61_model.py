"""V6.1 slice contact model: pad deflection u(theta), clamp, detent torque and strain against print error e.

Fast 3D-slice model (rounded pad edge, blended pockets) used to tune v6.1-click.json. Checked against the exact
CAD interference sweep in click61_sweep.py. Estimates only: E = 1500 MPa PETG, mu = 0.2, fixed-fixed leaves."""
import numpy as np, math
from shapely.geometry import Point, box as sbox
from shapely import affinity
def base_params(**kw):
    p=dict(bossD=11.0,rootD=6.6,depth=2.5,flats=7.0,pointZ=-1.36,noseR=0.9,cupR=1.0,drop=0.20,bias=0.165,
           blend=0.30,padEdge=0.30,noseSlope=1.0,endGap=0.54,halfSpan=10.9,springWidth=1.40,springTop=1.60)
    p.update(kw); return p
def radius(z,p): return p['bossD']/2+z*(p['bossD']-p['rootD'])/(2*p['depth'])
def tip(p): return radius(p['pointZ'],p)-p['bias']-p['drop']
def boss_slice(z,p,e=0.0):
    r=radius(z,p)+e
    c=Point(0,0).buffer(r,720)
    b=p['flats']/2+e
    slab=affinity.rotate(sbox(-50,-b,50,b),45,origin=(0,0))      # flats normal at 135/-45
    c=c.intersection(slab)
    for a in (0,90,180,270):
        d=r+p['cupR']-p['drop']
        c=c.difference(Point(d*math.cos(math.radians(a)),d*math.sin(math.radians(a))).buffer(p['cupR'],360))
    if p['blend']>0: c=c.segmentize(0.02).buffer(-p['blend'],resolution=64).buffer(p['blend'],resolution=64)
    return c
def centre_offset(z,p):
    """pad circle centre (outward) offset vs. z: vertical below, 1:1 retreat above, rounded by padEdge."""
    z0=p['pointZ']; rho=p['padEdge']; t=rho*math.tan(math.radians(22.5))
    if rho<=0: return max(0.0,(z-z0)*p['noseSlope'])
    if z<=z0-t: return 0.0
    if z>=z0+t/math.sqrt(2): return (z-z0)
    zc=z0-t; return rho-math.sqrt(max(0,rho**2-(z-zc)**2))
def u_curve(thetas,p,e=0.0,zs=None,step=0.003):
    if zs is None: zs=np.r_[np.linspace(-p['depth']+p['endGap'],p['pointZ']-0.2,4),np.linspace(p['pointZ']-0.15,p['pointZ']+0.4,23),np.linspace(p['pointZ']+0.5,0,6)]
    R=p['noseR']; cy0=tip(p)+R
    slices=[]
    for z in zs:
        poly=boss_slice(z,p,e); ring=poly.exterior; n=int(ring.length/step)
        P=np.array([ring.interpolate(t*ring.length).coords[0] for t in np.linspace(0,1,n,endpoint=False)])
        slices.append((P,cy0+centre_offset(z,p)))
    out=[]
    for th in thetas:
        t=math.radians(th); c,s=math.cos(t),math.sin(t); best=-9
        for P,cy in slices:
            x=P[:,0]*c-P[:,1]*s; y=P[:,0]*s+P[:,1]*c
            m=(np.abs(x)<R)&(y>0)
            if m.any(): best=max(best,np.max(y[m]+np.sqrt(R*R-x[m]**2))-cy)
        out.append(max(0.0,best))
    return np.array(out)
def k_pair(p,E=1500): L=2*p['halfSpan']; return 32*E*(p['depth']-p['endGap']+p['springTop'])*p['springWidth']**3/L**3
def mech(p,e=0.0,mu=0.2,TH=None):
    if TH is None: TH=np.arange(-30,30.01,0.25)
    u=u_curve(TH,p,e); k=k_pair(p); S=0.88; red=1/(1+S*S*k/264.5)
    U=0.5*k*u**2; T=np.gradient(U,np.radians(TH)); i0=np.argmin(abs(TH))
    us=u[i0]; uc=u.max(); L=2*p['halfSpan']; h=p['springWidth']
    D=S*k*us*red; Tf=mu*(S*k*uc*red*14.9+1.33*k*uc*4.3)
    rel=float(max(0,np.max(-T[(TH<0)&(TH>-25)]))); over=float(max(0,np.max(T[(TH>0)&(TH<25)])))
    return dict(e=e,k=k,u_seat=us,u_crest=uc,clamp=D,rel_geom=rel,over_geom=over,rel_total=rel+Tf,strain=1200*h*uc/L**2,TH=TH,u=u,T=T)
if __name__=="__main__":
    import sys
    p=base_params()
    for e in (-0.15,-0.1,-0.05,0,0.05,0.1,0.15,0.2,0.25):
        r=mech(p,e); print({k:(round(v,3) if isinstance(v,float) else '') for k,v in r.items() if k not in('TH','u','T')})
