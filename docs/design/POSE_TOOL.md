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

**The shoulder and the hip.** From the ring by the click the app follows the limb towards the body. Where it widens into the body is its root. A click within about one and a half half-widths of the root, or on the body beside it, means the root: the whole arm turns at the shoulder, the whole leg at the hip. A click further down means the elbow or the knee and bends there, so both are possible. No colors are used for this. A click on the hand or the foot itself means the wrist or the ankle, not a cap of the fingers or the toes.

## How it bends

There are two kinds of joint, and the app chooses.

### Elbow, knee, a neck in long hair, a braid: like a tube

Like a tube, not like a hinge. Between "stays" and "goes along" lies a stretch of the limb; every cross-section of it keeps its shape and turns by its share, and the middle line keeps its length. That is why a joint does not pinch and why the volume stays. The usual ways (blending two positions, or two turns about one point) make the elbow thin or bulge.

- The stretch begins a little before the click and ends where the limb gets 1.3 times as wide, so a shoulder does not pull the chest along. It grows with the angle, so that the inside of the bend has room.

### Shoulder and hip: about one place inside the body

The whole limb turns about one place, the middle of its root, a little inside the body. The skin round it follows less and less: fully on the limb, not at all a little way into the body.

- "A little way" is measured along the skin (fast marching over the triangles, Kimmel and Sethian 1998), not through the air. So a skirt, hair or a hand that hangs close by is not pulled along.
- Every point turns by its own share about the same place and keeps its distance from it (one turn, no mixing of positions), so the shoulder does not get thin as with the usual mixing of two positions.
- Only a short piece of the arm itself is soft, eight tenths of half its width. A longer one leaves a notch above a lifted arm, a shorter one makes a thick arm touch sooner. A wide turn needs more room and takes it from both sides, the body and the arm.
- The joint ends where the skin of the body lies one and a quarter half-widths past the root: that skin belongs to something else, such as the other leg. The limb gives more instead. Without this rule the other leg was pulled along by 2.6 mm at its top on a figure of 100 mm; now by about 1 mm. Ending it at one half-width made a raised leg go through the body.
- How far it may turn before the skin folds is known beforehand for each triangle, from how quickly the share changes there.
- A limb that comes out of something, such as a leg from under a skirt, is told by the skin round its root: it is mostly a flat face square to the limb. What it comes out of stays as it is, and only the limb's own skin gives way. Short or curled limbs, such as a short leg or a curled tail, do the same.
- Before the app settles for this kind of joint it tries it by 8° about its own length and to two sides, each both ways. When that touches at once and bending like a tube does not, as for a head with long hair that lies on the back, it bends like a tube, and as softly as it can, so that the hair gets no kinks.

### Both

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
- A shoulder lifted by 90° gets a notch on top, where the skin is pushed together, and the side of the chest is pulled out below the arm. A real shoulder blade would move along; here it does not.
- A limb stops where it touches something, such as the head or a shell, and the panel says so. It is not pushed aside.
- A click in the middle of a face means a place in the head, not the neck: click the neck, or low on the head.
- Finding the joint takes longer on a very detailed model, because it is tried first (see the test results).
- Arms whose hands are joined to each other do not move.
- Cloth does not swing: a sleeve goes along with the arm as far as it is joined to it.
- Nothing is said about how the new pose prints. That is for Print, as with any other model.
- Computer sizes only.

## Where the ideas are from

The rod with cross-sections that stay as they are is long known (Euler, Bernoulli). Distances along the skin are measured as Kimmel and Sethian described (Computing geodesic paths on manifolds, 1998). The way it is used, by two clicks, follows what the owner showed. Nothing was copied from any other program.
