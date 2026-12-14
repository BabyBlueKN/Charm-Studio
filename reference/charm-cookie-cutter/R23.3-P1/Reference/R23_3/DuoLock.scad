// R23.3 mechanical variant coupon. Millimetres. Same R23.2 mounting coordinates.
$fn=96;
part="lever"; extension=5; fit=.05; jaw="standard"; wrap=330; ring_od=7.1; bore=5.10; ear_bore=5.05;
pivot=-1.7; boss=8.1; stamp_z=-1.95;
module railprofile(neck,head,depth,sign=1,join=0){
 polygon([[-neck/2,join],[neck/2,join],[neck/2,sign*.95],[head/2,sign*1.2],[head/2,sign*depth],[-head/2,sign*depth],[-head/2,sign*1.2],[-neck/2,sign*.95]]);
}
module alongx(x,l){translate([x,0,0]) rotate([90,0,90]) linear_extrude(height=l) children();}
module groove(){translate([0,0,stamp_z])alongx(4.95,7.70)railprofile(2.70,3.80,2.05,-1);}
module stamp(){difference(){translate([5,-7,stamp_z-4])cube([17,14,4]);groove();}}
// Entry track and deeper terminal seat; no cut in either retaining jaw side wall.
// nominal dimple bottom Z=-.35, crest floor Z=-.25 (standard) / -.15 (firm).
module camtool(a,base){translate([pivot+(boss-pivot)*cos(a),(boss-pivot)*sin(a),base])cylinder(h=1.4-base,d=4.15);}
module camtrack(){
 floor=jaw=="firm"?-.15:-.25;
 for(a=[0:3:54])hull(){camtool(a,a==0?-.50:floor);camtool(a+3,floor);}
 camtool(0,-.50);
}
module receiver(){
 // Both jaws have full bearing surfaces. One-piece C frame, broad continuous rail.
 ceiling=jaw=="firm"?3.68:3.79; roof=2.4; lower=1.05;
 difference(){union(){
  translate([5.2,-6.5,stamp_z])cube([7.4,11.1,lower-stamp_z]);
  translate([5.2,-6.5,lower-.05])cube([5.6,2.2,ceiling+roof-lower+.05]);
  translate([5.2,-6.5,ceiling])cube([5.6,11.1,roof]);
  translate([0,0,stamp_z]) intersection(){
   alongx(5.2,7.4)railprofile(2.70-2*fit,3.80-2*fit,2.025-fit,-1,.05);
   translate([0,0,-3])linear_extrude(height=3.1)polygon([[5.19,-2],[12,-2],[12.61,-1.45],[12.61,1.45],[12,2],[5.19,2]]);
  }
 }camtrack();}
}
module lever(){difference(){union(){
 translate([0,0,1.15])linear_extrude(height=2.4) union(){
  // 7.8 mm round hub, short blended shoulder, 5 mm parallel-sided arm.
  hull(){translate([pivot,0])circle(d=7.8);translate([pivot+4.5,0])circle(d=5);}
  hull(){translate([pivot+4.5,0])circle(d=5);translate([boss+1.9+extension-2.5,0])circle(d=5);}
 }
 translate([boss,0,-.35])cylinder(h=1.51,d1=2.65,d2=3.8);
 translate([pivot,0,.12])cylinder(h=1.05,d1=6.3,d2=7.5);
 }translate([pivot,0,.06])cylinder(h=3.65,d=bore);}}
module rod(){translate([pivot,0,0])union(){
 translate([0,0,-6.25])cylinder(h=.65,d1=3.65,d2=4.85);
 translate([0,0,-5.60])cylinder(h=.25,d=4.85);
 translate([0,0,-5.35])cylinder(h=1.40,d=4.00);
 translate([0,0,-3.95])cylinder(h=7.60,d=5.0);
 translate([0,0,3.65])cylinder(h=1.25,d=7.4);
}}
module halfrod(){intersection(){rod();translate([-20,0,-10])cube([40,10,20]);}}
module ring(){r=2.05;R=ring_od/2; a=(360-wrap)/2; n=ceil(wrap);linear_extrude(height=1.25) offset(r=.10) offset(delta=-.10) polygon(concat([for(i=[0:n])let(t=a+wrap*i/n)[R*cos(t),R*sin(t)]],[for(i=[n:-1:0])let(t=a+wrap*i/n)[r*cos(t),r*sin(t)]]));}
module rim(){difference(){union(){
 translate([0,17,0])rotate([90,0,0])linear_extrude(height=34) polygon([[4.65,0],[4.65,-15],[3.90,-15],[2.65,-4],[2.65,0]]);
 translate([0,17,0])rotate([90,0,0])linear_extrude(height=34) polygon([[-1.35,0],[2.65,0],[2.65,-4],[-1.35,-2.5]]);
 translate([0,0,-4])linear_extrude(height=4)hull(){translate([pivot,0])circle(d=10.6);translate([pivot,boss-pivot])circle(d=7.0);translate([2.55,-5.3])square([.20,20.0]);}
 }translate([pivot,0,-4.1])cylinder(h=4.2,d=ear_bore);for(a=[0:3:87]) hull(){camtool(a,-.25);camtool(a+3,a==87?-.50:-.25);} camtool(90,-.50);}}
if(part=="receiver") rotate([0,-90,0])receiver();
if(part=="stamp") rotate([180,0,0])stamp();
if(part=="lever")rotate([180,0,0])lever();
if(part=="halfrod")rotate([90,0,0])halfrod();
if(part=="ring")ring();
if(part=="rim")rotate([180,0,0])rim();
if(part=="assembly"){rim();stamp();receiver();lever();rod();translate([pivot,0,-5.35])ring();}
