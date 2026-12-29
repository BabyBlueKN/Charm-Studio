## Changelog

### The seam you see closes first

Parts that were cut from one another had the same room everywhere, so a large curved joint could touch deep inside while its visible seam still stood open. New cuts of every kind (flat, along a line, round a limb, pulled off, tapered, band) now have a narrow band along the seam that is snug, and a little more room behind it: 0.2 mm on flat joints, up to 0.25 mm in large bowls, where the band has 0.15 mm. The room is taken from the hidden face of the part that stays. Skin that is seen does not change, but for a hair right at the seam where a joint slides together.

The room is made last, when parts are checked, saved or sent to Print, and it goes by how each part lies then. A part that is printed on the face of its joint keeps that face flat and the other part gives the room. When a part is turned, laid another way or cut again, this is worked out anew by itself. Where both parts lie on the joint it stays snug. It can be stopped while it works, and nothing is worked out twice. A part has the same room whether its support is joined to it or only touches it.

No wall gets thinner than 0.8 mm for it, at the seam as well; only the pointed edge of a part, right at the seam, may give a hair. Thin sheets that belong to the model are never touched. A hollow part keeps the wall that was asked for behind its joints too: there it is made that much thicker beforehand. Joints under 6 mm across and pressed-in parts stay as they were, their pegs too. A larger part that comes straight off is cut with 0.15 mm at once, not 0.10. The message after saving counts the joints that stayed snug and says why. Large joints are worked on piece by piece, so that they fit into memory; one larger than half a ball of 256 mm stays snug, and the message says so. Peg tips of parts pulled straight off are bevelled. Splits and connectors saved before keep their numbers and come out as they did (cleanup 19 for new ones).

Behind "?" in the connector section one line and a small drawing say how the parts close.

"Check before printing" also tries where two parts touch first while they are pushed together, and names a joint that would touch inside before its seam closes, also when that seam stands open by up to 3 mm. Each joint is tried along the way its own cut comes apart, whatever was cut later.

All sizes are in `packages/defaults` (`splitter.jointRoom`). The 0.15 mm at the rim and 0.25 mm inside were chosen by the owner after one test print on an A1, one joint, three values (0.15, 0.25 and 0.38 mm inside). They are not proven for every joint, and the other sizes are NOT TESTED in print.

## Test results

### Room behind the seam

The large bowls below were measured with the first values, 0.13 mm at the rim and 0.38 mm inside, unless they say otherwise.

With the chosen 0.15 and 0.25 mm six local figures were cut again from start to end. 41 joints got room, 11 of them not where a wall is thin; one stayed snug as both parts lie on it, and it is said; for none was there no safe place. Skin that is seen gives way only right at a seam: at most 2.3 mm2 on a figure, no further than 0.30 mm from the seam. No spot became thinner than it was as cut, where that was compared. One seam of a cut stands open by 1.4 mm and touches inside first, with and without the room; the check names it now. The room took 512 of 8,402 s of processor time, 6 %; on one figure 13 %, more than the 10 % aimed at.

Filaments: a part that was painted by hand and gives room keeps its filaments, on the parts sent to Print and in the saved project: joined to its support and only touched by it, no skin has the wrong filament, and as much is painted as without room, to within 1 %.

Clean colours: a part that gives room is saved with the colours that were cleaned, in the same shape as without; a test takes a stripe off that ends right at the seam where the room begins.

Browser tests: the saved parts of a ring add up to the whole less the room that the cut says it took (91 mm3 of 78,762), within the same 0.01 % as before; without room they add up to the whole within a millionth. This also showed that a hollow part could lose up to 0.25 mm of its wall behind a joint. Fixed: a test measures the wall in the saved file, 1.96 mm of the 2 mm asked for before, more than 2 mm now.

New tests cover flat, bent, tapered, pulled and band cuts: gap at the rim and inside, which place touches first, volume, closed parts, unchanged skin away from the seam, whole pegs, the bevelled tip, joints under 6 mm, and splits kept with older numbers. Others cover how parts lie (flat face kept, room from the other part, none where both lie on it, anew when a part is turned), saving from end to end, and each joint along its own way. The touching unit tests passed, file by file; so did typecheck and lint of the changed files.

Least wall: beside a 0.85 mm wall the first version left 0.72 mm; now 0.85 mm stays. What was made is measured again from both sides, and is made once more where a wall under 0.8 mm was still touched, so that a groove 0.12 mm wide is found as well. A sheet 0.25 mm thin over a slit of 0.05 mm that belongs to the model is not touched. These tests fail on the first version.

Even room: a flat face of 150 mm made of two triangles touched inside at 0.12 mm; now it has 0.20 mm everywhere. Large joints: a bar of 1500 by 60 mm, leaning, came out closed with 0.19 to 0.20 mm inside, in 211 s of processor time and at most 0.9 GB for all of the program. In a bowl of 160 mm, worked on in blocks, a few places at the edges of the blocks had stayed snug, one of them wholly: now nothing inside touches before 0.29 mm, in 132 s and 1.0 GB. After the review solids are freed as soon as they are replaced: the same bowl takes 86 s, and one of 256 mm 168 s and at most 0.95 GB while the room is made. A bowl of 500 mm took 4.8 GB; a joint that large now stays snug and is said.

With the first values, on six local figures at print size, 105 joints were measured before and after. 42 got room, 2 had nowhere for it, and the rest were too small or are pressed in, both as before. None failed. On the one figure measured with both versions, spots thinner than 0.8 mm that were carved fell from 10.2 to 0.3 mm2. On all six together 10 mm2 are left, at most 1.5 mm2 in one joint and 0.03 to 0.1 mm deep where looked at: nearly all of it the pointed edge right at a seam, where skin and joint face run together and every part tapers to nothing. The check leaves that edge out; since the review nothing at all is left elsewhere, and a joint where that cannot be had gets no room.

A part that lies on its joint while it prints keeps that face flat, and the other part gives the room. On one local figure the first layer of that part stays 950 mm2, as split; with the room cut out of that part instead it would shrink to 304 mm2 (calculated, not sliced).

Support that only touches: one part printed both ways has the same hidden faces to 0.03 mm, with 0.20 mm of room either way, also where the support has to be joined after all. A part asked for in a form the room was not made for is refused, not saved snug. Both tests fail without the fix.

A thin edge that would come loose no longer costs the whole joint its room, only its own place. A joint that stays snug for a good part is counted by what was made, and the message says so; that test fails without the fix. Both were found when two figures were cut from start to end; the saved joints of these were then made again with the fixes, the whole cuts were not. In those cuts the room took 38 of 1,155 s and 43 of 1,098 s of processor time.

The added processor time is 33 to 190 s for a figure, measured joint by joint on finished parts; the cuts of such a figure take 850 to 3,500 s.

A second reviewer read the work. What was true is fixed, each with a test: skin that is seen, where the other part lies against it beside a joint, could be carved without the check failing (on one local figure at 3 of 10 joints); a hidden face of another cut close by counted for the joint and made it look bent; dust and 0.02 mm were left out of the check of the 0.8 mm wall away from the seam as well; the ring of a band was tried from the wrong side; a seam open by more than 0.6 mm was passed over; a joint under 6 mm got another peg tip.

One joint was printed on an A1 with 0.15, 0.25 and 0.38 mm inside: the owner found all three fine and chose 0.25 mm. The pair measures 0.147 mm at the rim and 0.249 mm inside in the model, and comes out the same with this version. That joint was cut by hand with 0.15 mm all over. A part the app pulls straight off, 6 mm across or more, is now cut with 0.15 mm as well, so its rim is as printed also where the seam ends in a pointed edge. No other joint has been printed with this room.
