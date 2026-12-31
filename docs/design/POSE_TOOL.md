# Pose (3D Imagine, step Edit; W-88)

Bends a leg, lifts an arm, turns a head of an opened 3D model, before it is split. The owner saw a tool that does this in real time and wants the same, easier to use.

## For the person

**Pose** in the tools of Edit, then three steps, and the panel always says the next one:

1. **Start:** click where the movement starts, such as the shoulder.
2. **End:** click what should move, such as the hand. What goes along turns blue.
3. **Drag:** the round handle moves the end, the smaller one beside it turns it about its own length (also as "Turn" in the panel; dragging a nose or the tip of a foot sideways turns the head or the leg too, and "Turn" shows it). The figure follows at once and keeps its colors.

Each time the pointer lets go is one step of Undo, and Undo puts the handle back as well. **As before** straightens it again, **Another place** starts at the next joint, **Done** closes. By keyboard: Enter takes the middle of the view, the arrow keys move a chosen handle by 2° (with Shift 10°), Escape goes back one thing at a time.

Under **More**: how soft the joint is (0 to 100 % of what this joint has room for, so the slider does something on a short neck too), and two brushes, **Goes along** and **Stays**, for when the app chose too much or too little. No word like skeleton or rig anywhere.

When something cannot move, it says why in one sentence. An arm that has grown together with the dress offers **Free it first**, which opens *Free what touches* in Prepare with the same model. It makes room between an arm and a dress; two hands that are joined to each other it takes as one, so such arms do not move, and the panel says so.

## What moves (packages/mesh/src/bendPose.ts)

The app looks for the narrowest ring round the limb near the first click that parts the second click from the rest of the figure. The ring is flat and is followed through the triangles, not through space, so a hand that lies beside a skirt never takes the skirt along: there is no way over the skin from one to the other that does not pass the ring. No such ring means that it has grown together (`grown`). The same goes for a limb that is part of a closed loop, such as an arm whose hand is joined to the other hand: a narrow ring round it parts nothing, and a much longer one that goes across both arms is not taken (`loop`). Pieces that are not joined to the skin, such as eyes, go with the skin nearest to them. Two clicks on separate pieces are `apart`, two clicks at the same place are `near`.

## How it bends

Like a tube, not like a hinge. Between "stays" and "goes along" lies a stretch of the limb; every cross-section of it keeps its shape and turns by its share, and the middle line keeps its length. That is why a joint does not pinch and why the volume stays. The usual ways (blending two positions, or two turns about one point) make the elbow thin or bulge.

- The stretch begins a little before the click and ends where the limb gets 1.3 times as wide, so a shoulder does not pull the chest along. It grows with the angle, so that the inside of the bend has room.
- The turn stops before the skin on the inside would fold (`allowed`), and it is taken back to the last good place when the skin would go through itself or anything else of the figure (`free`).
- A shape is always made from the figure as it was when the joint was chosen. Ten drags are as exact as one.

All numbers are in `poseDefaults` (packages/defaults/src/pose.ts).

## Live and exact

While the pointer moves, only 33 turns and places of the middle line go to the graphics card, which bends the points itself (packages/render/src/posedPart.ts). When it lets go, a worker (apps/web/src/pose/pose.worker.ts) makes the exact shape from the same 33 steps and looks for places where the skin goes through itself. A newer drag drops the answer to an older one.

A figure that stood on the plate stands on it again after a pose, and none reaches below it; that is part of the same step of Undo.

When the model was split before, the panel says so. The split itself is safe: going to Split with another shape asks first, as after any change of the shape ([SHARED_3D_SPACE.md](SHARED_3D_SPACE.md)), and the one that was made is kept.

`positions` of the part change and nothing else: triangles keep their numbers, so colors and painting stay. Text on the part is bent with it and is from then on part of the model. Parts with screw holes or extra shaping are refused with the reason: pose first, holes after. Parts of a cookie set are never posed.

## Limits of the first version

- One joint at a time; a whole leg is a hip and then a knee.
- A bend needs length: it begins where the arm leaves the body and takes more of the arm the further it is lifted. On a short, thick arm its middle comes to lie in the upper arm, near the elbow, and the shoulder itself does not turn.
- Arms whose hands are joined to each other do not move.
- Cloth does not swing: a sleeve goes along with the arm as far as it is joined to it.
- Nothing is said about how the new pose prints. That is for Print, as with any other model.
- Computer sizes only.

## Where the ideas are from

The rod with cross-sections that stay as they are is long known (Euler, Bernoulli). The way it is used, by two clicks, follows what the owner showed. Nothing was copied from any other program.
