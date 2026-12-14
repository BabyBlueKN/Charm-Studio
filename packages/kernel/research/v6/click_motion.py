"""Contact screen in the plane of each PETG follower. Units mm, N, degrees."""
import json
from pathlib import Path
from types import SimpleNamespace
from math import radians, cos, sin, sqrt
import numpy as np

ROOT = Path(__file__).resolve().parents[4]
OUT = ROOT/"docs/research/v6"
fields = {}
for suffix in ("", "-cone", "-upright", "-click"):
    fields.update(json.loads((ROOT/f"packages/defaults/research/v6{suffix}.json").read_text()))
P = SimpleNamespace(**fields)


def radius(z,p):
    return p.bossD/2+z*(p.bossD-p.rootD)/(2*p.depth)


def tip(p):
    return radius(p.pointZ,p)-p.bias-p.drop


def stroke(p,turn,error=0.,n=241):
    # Each slice of the drafted nose and pocket is a circle. Take the envelope
    # of boss material behind the leading edge of the nose after the two cuts.
    t = radians(turn)
    x = np.linspace(-p.noseR,p.noseR,n)[None,:]
    z = np.r_[np.linspace(-p.depth+p.endGap,p.pointZ,21),
              np.linspace(p.pointZ,0,41)[1:]][:,None]
    r = radius(z,p)+error
    high = np.minimum(np.sqrt(r*r-x*x),(p.flats/2+error+x*sin(t))/cos(t))
    # Express the stationary stamp pockets in the rotating pad frame.
    for a in (radians(45)-t, -radians(45)-t):
        u = r+p.cupR-p.drop
        disc = p.cupR**2-(x-u*sin(a))**2
        lo = u*cos(a)-np.sqrt(np.maximum(0,disc))
        high = np.where((disc>0)&(high<u*cos(a)+np.sqrt(np.maximum(0,disc))),np.minimum(high,lo),high)
    front = tip(p)+p.noseSlope*np.maximum(0,z-p.pointZ)+p.noseR-np.sqrt(np.maximum(0,p.noseR**2-x*x))
    return max(0.,float(np.max(high-front)))


def screen(p,error=0.,E=1500):
    angles = np.arange(181)/4
    u = np.array([stroke(p,a,error) for a in angles])
    L = 2*p.halfSpan
    h = p.springWidth
    k = 32*E*(p.depth-p.endGap+p.springTop)*h**3/L**3
    torque = np.diff(.5*k*u*u)/radians(.25)
    slope = (p.bossD-p.rootD)/(2*p.depth)
    return u,dict(error_mm=error,E_MPa=E,stiffness_pair=k,peak_mm=max(u),seated_mm=u[-1],
              draw_N=k*u[-1]*slope,stress_MPa=12*E*h*max(u)/L**2,
              lift_6N_mm=max(0.,(6/(k*slope)-u[-1])/slope),
              reverse_Nmm=-min(torque),install_Nmm=max(torque))


if __name__=="__main__":
    for error in [-.10,0,.10]:
        u,r=screen(P,error)
        print(r,u[::10])
