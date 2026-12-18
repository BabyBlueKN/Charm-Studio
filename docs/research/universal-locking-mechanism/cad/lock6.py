"""LK-04 revision 1. Assumed mm. Bolt bears on the negative Y rail."""
from parts import P, V, GAP, WALL, box, slab

K = P["lock6"]
T, W, C = K["travel"], K["width"]/2, K["follower"]
F, Z, B = K["floor"], K["top"], K["leaf"]
A, D = K["stop"], 8.1
R, H = K["ramp"], K["rise"]
M = C-T/2
END = 4.2
TAIL = 8.95
FLAT = .16
GATE = .72


def bolt(s=0):
    x = K["tip"]
    body = slab([(x,-W),(A-T,-W),(A-T,.25),(D,.25),(D,-W),(TAIL,-W),
                 (TAIL,W),(M+R,W),(M,W+H),(M-R,W),(x,W)],F,Z)
    # Thumb rib on the continuous side of the slotted shank.
    pad = box(4.75,TAIL,.25,W,Z,5.0).fuse(box(6.6,TAIL,.25,W,5,6.2))
    return body.fuse(pad).clean().translate(V(s,0,0))


def deflection(s):
    return K["preload"] + H*max(0,1-max(0,abs(s-T/2)-FLAT)/R)


def arm(click, displacement):
    # Cubic cantilever up to a translating rigid head. Both start on bed.
    end = C if click else (A+D)/2
    start = K["root"]
    t = B if click else GATE
    def edge(i):
        u = i/16
        return start+(end-start)*u, 3.75+displacement*u*u*(3-u)/2
    path = [edge(i) for i in range(17)]
    y = path[-1][1]
    if click:
        tip = W-K["preload"]+displacement
        head = [(C-.75,y),(C-FLAT,tip),(C+FLAT,tip),(C+.75,y)]
    else:
        head = [(A,y),(A,.55+displacement),(D,.55+displacement),(D,y)]
    # Clip the beam at the head and give the head its full back thickness.
    path = [(x,h) for x,h in path if x<head[0][0]]
    outline = path+head+[(head[-1][0],y+t),(head[0][0],y+t)]
    outline += [(x,h+t) for x,h in reversed(path)]
    return slab([(x,h if click else -h) for x,h in outline],0,5)


def frame():
    # Slots around both beams run through the bed. Keep a spine under the bolt.
    h = box(GAP,WALL,-10,10,0,8).fuse(box(GAP,WALL+5,-10,10,0,F))
    for y in (-6.7,3.05):
        h = h.cut(box(K["root"],8,y,y+3.65,-1,9))
    h = h.fuse(box(GAP,END,-3.05,3.05,0,5),
               box(END,6.65,-3.05,-W,0,Z),
               box(WALL,9.3,-1.6,1.6,0,F))
    # Back the gate against an outward tug while leaving its assembly stroke clear.
    h = h.fuse(box(7,9.6,-8,-6.7,0,F), box(8.4,9.6,-7,-2,0,5))
    return h.cut(box(0,END+.01,-W,W+K["play"],F,Z+K["roofGap"]),
                 box(6.7,8.4,-3.1,-.25,-1,6),
                 box(7.65,10,.95,3.1,-1,6)).clean()


def site():
    return frame().fuse(arm(True,0),arm(False,0)).clean()


def rim():
    h = site()
    return h.fuse(h.translate(V(0,K["pitch"],0))).clean()
