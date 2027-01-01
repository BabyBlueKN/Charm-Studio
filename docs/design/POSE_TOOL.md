# Pose (3D Imagine, step Edit; W-88)

Bends a leg, lifts an arm, turns a head of an opened 3D model, before it is split. The owner saw a tool that does this in real time and wants the same, easier to use.

## For the person

**Pose** in the tools of Edit, then three steps, and the panel always says the next one:

1. **Start:** click where the movement starts, such as the shoulder.
2. **End:** click what should move, such as the hand. What goes along turns blue.
3. **Drag:** the round handle moves the end, the smaller one beside it turns it about its own length (also as "Turn" in the panel; dragging a nose or the tip of a foot sideways turns the head or the leg too, and "Turn" shows it). The figure follows at once and keeps its colors.

Each time the pointer lets go is one step of Undo, and Undo puts the handle back as well. **As before** straightens it again, **Another place** starts at the next joint, **Done** closes. By keyboard: Enter takes the middle of the view, the arrow keys move a chosen handle by 2° (with Shift 10°), Escape goes back one thing at a time.

Under **More**: how soft the joint is (0 to 100 % of what this joint has room for, so the slider does something on a short neck too), and two brushes, **Goes along** and **Stays**, for when the app chose too much or too little. No word like skeleton or rig anywhere.

When something cannot move, it says why in one sentence. When a limb has grown to something else, it names that by its color ("has grown to the yellow part beside it") and an orange ring in the picture shows the place; **Free it first** opens *Free what touches* in Prepare with the same model. That makes room between an arm and a dress. Without that it can be moved all the same when it has room: the skin where it has grown on is pulled along, and the panel says that small turns look best. Two hands that are joined to each other do not move; the panel says that they are joined. It does not say "hand" or "dress": from the shape alone nobody can tell a hand from the end of a curl for sure, and a wrong name is worse than a color.

## What moves (packages/mesh/src/bendPose.ts)

The app looks for the narrowest ring round the limb near the first click that parts the second click from the rest of the figure. The ring is flat and is followed through the triangles, not through space, so a hand that lies beside a skirt never takes the skirt along: there is no way over the skin from one to the other that does not pass the ring. No such ring means that it has grown together (`grown`). The same goes for a limb that is part of a closed loop, such as an arm whose hand is joined to the other hand: a narrow ring round it parts nothing, and a much longer one that goes across both arms is not taken (`loop`). To show what holds it, the ring round the limb at the first click is shut: the way over the skin from the end to the rest then goes through the place where it has grown on, and there the narrowest ring round the way gets much wider (`whatHolds`). Pieces that are not joined to the skin, such as eyes, go with the skin nearest to them. Two clicks on separate pieces are `apart`, two clicks at the same place are `near`.

**The shoulder and the hip.** From the ring by the click the app follows the limb towards the body. Where it widens into the body is its root. A click within about one and a half half-widths of the root, or on the body beside it, means the root: the whole arm turns at the shoulder. A click further down means the elbow or the knee and bends there, so both are possible. No colors are used for this. A click on the hand or the foot itself means the wrist or the ankle, not a cap of the fingers or the toes.

Pieces of their own in the same mesh go by what they lie on (`packages/mesh/src/loosePieces.ts`), not by where most of them lies. The skins are compared in small cubes, which gives how much of each piece lies on the limb, on what stays, and on each other piece. All pieces are weighed together, so their order does not matter; then each one goes or stays as a whole:

- One goes along when most of what it lies on goes: an eye, a button, a flower in the hair, and a braid that hangs from the head.
- A small thing does not carry a large one, and does not hold it back. The apple in a hand goes with the hand; the head whose chin it touches does not. Large means larger than the limb.
- One that is larger than the limb and stands on the plate stays, such as a skirt or a second figure.
- One that touches nothing but hangs in the air no further off than half the limb's width, and does not stand on the plate, goes with the limb: a thing in a hand.
- When the app is not sure, the piece stays and one line names it with its color: for example hair in one piece with a braid that reaches down to the dress. What lies on it is named with it. **Take it along** takes it along like a stroke of the brush; Undo takes that back. The line goes once something is painted on that piece itself. More than five pieces are not counted in the line.

A piece that is swallowed whole by a hand counts as a collision too, though no skins cross then. Every piece is looked at, in four places each; a place is inside only when closed skin lies above it and below it, so a cape over it does not count.

## While the exact shape is made

Dragging shows a fast picture; the exact shape follows a moment later. What the person did last is never dropped for that: Done and **Another place** wait for a turn by keys and for a stroke of the brush, and so does a file. A change that would overtake the shape (another size, a lock, a cut of the same part) is not made during that moment, and a message says so: made before the pose it would throw the pose away, and made after it unasked it would surprise. `DocumentStore.guard` is the one place where all changes pass. Undo, Redo, a deleted part and another design win over the pose.

## How it bends

There are three kinds of joint, and the app chooses.

### Elbow, knee, hip, a neck in long hair, a braid: like a tube

Like a tube, not like a hinge. Between "stays" and "goes along" lies a stretch of the limb; every cross-section of it keeps its shape and turns by its share, and the middle line keeps its length. That is why a joint does not pinch and why the volume stays. The usual ways (blending two positions, or two turns about one point) make the elbow thin or bulge.

- The stretch begins a little before the click and ends where the limb gets 1.3 times as wide, so a shoulder does not pull the chest along. It grows with the angle, so that the inside of the bend has room.

A leg with the other one beside it is such a tube too, from just below the hip. Turning it whole like an arm was tried: the fold was deeper (87 % of the area left at 60 degrees against 99 %) and the top of the other leg came along by a millimeter. The other leg is told by a ring round the skin beside the limb, a little past its root, that is about as narrow as the limb.

### Shoulder: about one place inside the body, with a skin that fits best

The whole arm turns about one place, the middle of its root, a little inside the body. The skin round it follows less and less: fully on the arm, not at all a little way into the body.

- "A little way" is measured along the skin (fast marching over the triangles, Kimmel and Sethian 1998), not through the air. So a skirt, hair or a hand that hangs close by is not pulled along. It is three half-widths into the body and eight tenths of one into the arm.
- Skin beside the arm counts as further away than skin above it. So the side of the chest hardly moves, while the top of the shoulder follows.
- Moving each point by its own share of the turn left a notch on top of a lifted arm and pulled the chest out. Now each edge of a triangle is turned by its share, and the skin is what fits all turned edges best (a Poisson surface). It is worked out once for each joint, in five steps of the turn (`softSkin`); any turn after that is a sum of five turned vectors for each point.
- The arm stops before a notch comes: when skin over a small area (half of the half-width squared) is squeezed to less than half its length. How far that is, is worked out beforehand in 12 directions and for five turns about its own length, again for each softness: a stiff joint stops sooner. On the figure of the tests it is about 80 degrees upwards. The slider Turn holds the lift and ends where that lift is still allowed; each slider works from the pose at the start of its drag.

### A leg from under a skirt, a tail: about one place, with its own skin only

- A limb that comes out of something is told by the skin round its root: it is mostly a flat face square to the limb. What it comes out of stays as it is, and only the limb's own skin gives way. Short or curled limbs, such as a short leg or a curled tail, do the same.
- Every point turns by its own share about the same place and keeps its distance from it. How far it may turn before the skin folds is known beforehand for each triangle, from how quickly the share changes there.

Before the app settles for a shoulder or such a limb it tries it by 8° about its own length and to two sides, each both ways. When that touches at once and bending like a tube does not, as for a head with long hair that lies on the back, it bends like a tube, and as softly as it can, so that the hair gets no kinks.

### All

- The turn stops before the skin on the inside would fold (`allowed`), and it is taken back to the last good place when the skin would go through itself or anything else of the figure (`free`).
- A shape is always made from the figure as it was when the joint was chosen. Ten drags are as exact as one.

All numbers are in `poseDefaults` (packages/defaults/src/pose.ts).

## Live and exact

While the pointer moves, only 33 turns and places of the middle line go to the graphics card, which bends the points itself (packages/render/src/posedPart.ts). For a shoulder it also has the five vectors of each point of the joint, in a table of their own, which the worker makes again when the softness or the painting changes. When it lets go, a worker (apps/web/src/pose/pose.worker.ts) makes the exact shape from the same 33 steps and looks for places where the skin goes through itself. A newer drag drops the answer to an older one.

A figure that stood on the plate stands on it again after a pose, and none reaches below it; that is part of the same step of Undo.

When the model that is open is split, Edit gets the whole figure while Pose is open, and the cuts go along ("A model that is split" below). When that cannot be (the split is not open since a reload, or its parts were changed by themselves), the panel says so and one part is posed as before. The split itself is safe: going to Split with another shape asks first, as after any change of the shape ([SHARED_3D_SPACE.md](SHARED_3D_SPACE.md)).

`positions` of the part change and nothing else: triangles keep their numbers, so colors and painting stay. Text on the part is bent with it and is from then on part of the model. Parts with screw holes or extra shaping are refused with the reason: pose first, holes after. Parts of a cookie set are never posed.

## A model that is split

The person clicks Pose, sees the whole figure in place of its parts, poses it, and clicks Done. The cuts are made again in the new pose and the parts are back, with their names, colours and connectors. One Undo brings the old split back at once, one Redo the new one. Close without a turn, or Undo before the first one, puts the parts back as they were.

- The pose is a step of the model (`PosedStep`, `apps/web/src/split/recipe.ts`), before its first cut, like the step for another size. It holds only the corners that moved (`posedStep.ts`). The file stays the same and every triangle keeps its number, so an eye or a shoe that was chosen by its triangles is the same one.
- A line, a loop or a place goes along with the triangle it lies on. A straight cut is laid again through the line it made on the skin (`followPose.ts`), on the part it is made in. When that plane meets more than the limb, as where a chin came down over the neck, planes beside it are tried, leaning up to 40 degrees and at most 0.3 of the limb's width off the old line (`splitterDefaults.followPose`).
- Connectors are chosen and laid out as they were for that joint: a taper stays a taper. Pegs that were laid out over several parts at once are laid out anew. When one does not fit any more the app takes the kind that does, and says so.
- All or nothing. When one cut cannot go along, comes out as another part, or is more than 1.5 times as large or as small, the old split stays and one line names the part. Redo then shows the posed figure without its cuts.
- Not yet: after "Part two hands" the figure has other triangles, so it stays whole in Edit and that is said. A claw on a shelf of its foot, a loop with a stop at the foot, a rejoined part and a cut into many pieces at once (`GridStep`) do not go along.

## Limits of the first version

- One joint at a time; a whole leg is a hip and then a knee.
- An arm goes up to about the height of the shoulder and a little more, not straight up beside the head: there a notch would come. A real shoulder blade would move along; here it does not.
- A limb stops where it touches something, such as the head or a shell, and the panel says so. It is not pushed aside.
- A click in the middle of a face means a place in the head, not the neck: click the neck, or low on the head.
- Finding the joint takes longer on a very detailed model, because it is tried first (see the test results).
- Arms whose hands are joined to each other do not move until the hands are parted: **Part two hands**, also offered beside the reason ([PART_HANDS.md](PART_HANDS.md)).
- Cloth does not swing: a sleeve goes along with the arm as far as it is joined to it.
- Nothing is said about how the new pose prints. That is for Print, as with any other model.
- Computer sizes only.
- Finished parts put together in one file lie only about 0.15 mm apart. There a limb stopped after 0 to 9 degrees on the six figures tried, probably because nearly every turn closes that room at once (not measured further). Pose the figure first and split it afterwards.

## Where the ideas are from

The rod with cross-sections that stay as they are is long known (Euler, Bernoulli). Distances along the skin are measured as Kimmel and Sethian described (Computing geodesic paths on manifolds, 1998). The best fit of turned triangles is a published method (Yu and others, Mesh editing with Poisson-based gradient field manipulation, 2004; Zayer and others, Harmonic guidance for surface deformation, 2005). The way it is used, by two clicks, follows what the owner showed. Nothing was copied from any other program.
