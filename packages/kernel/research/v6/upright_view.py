"""Preview from the upright proposal and its original conical baseline."""
from upright import U, C, baseline, build
from model import box, spin, OUT
from shaded import render, teal, gold
import draw as d
from PIL import Image, ImageDraw


def sheet(number, title, subtitle, filename, panels):
    d.page(number,title,subtitle)
    for i,(heading,text,items,eye,span,center) in enumerate(panels):
        x,y = 60+(i%2)*852,210+(i//2)*590
        d.sheet.paste(render(items,eye,span,center,(826,458)),(x,y))
        d.label(x,y+470,heading,28,d.INK,True)
        d.label(x,y+509,text,22)
    d.save(filename)


if __name__=="__main__":
    stamp,prior,_ = baseline(C)
    h,_,_ = build(U)
    bed = box(-16,16,-16,16,-3,-U.depth+U.endGap)
    top = [(h,teal)]
    sheet("U1","V6   /   Socket down, grip upright",
          "Conical mount   •   Ø25.50 base   •   18.95 overall height   •   Ø4 grip bore",
          "upright",[
          ("01    Proposed print position","The socket mouth rests on the build plate.",
           top+[(bed,[158,172,181])],(.49,-1,.39),51,(0,0,5)),
          ("02    Grip and shoulder","The 15 mm exposed grip now has a 3.60 mm neck.",
           top,(1,-.52,.25),39,(0,0,6.6)),
          ("03    Underside","The 0.20 mm lead-in relieves the first layer at the opening.",
           top,(.3,-1,-1.4),44,(0,0,1)),
          ("04    Nominal assembly","Same 4 mm test backing, 2.50 mm recess and tapered boss.",
           top+[(stamp,gold)],(.53,-1,.58),54,(0,0,4.2))])
    def half(obj):
        return obj.cut(box(-30,30,-30,0,-10,30))
    def end(obj):
        return spin(obj.cut(box(0,30,-30,30,-10,30)),-90)
    sheet("U2","Sections   /   supporting the next layer",
          "The top row compares the same cut at the same scale. The lower views show the revised part.",
          "upright-sections",[
          ("Previous   /   flat roof","9.00 mm maximum span. The shelf extends 1.55 mm per side.",
           [(half(prior),teal)],d.FRONT,29,(0,0,2)),
          ("Revised   /   45° roof","3.20 mm closing bridge. The remaining seat step is 0.35 mm.",
           [(half(h),teal)],d.FRONT,29,(0,0,2)),
          ("Grip section   /   across the neck","The shoulder curves around the roof. Minimum skin here is 1.37 mm.",
           [(end(h),teal)],d.FRONT,19,(0,0,2.1)),
          ("Seat detail   /   installed","The flat rests on 0.20 mm of backing beyond the recess edge.",
           [(half(h),teal),(half(stamp),gold)],d.FRONT,8,(10.5,0,-.3))])
