## Changelog

### 2026-12-28 - 3D Splitter - Group parts and split one part, before anything is cut

- **Select parts** of a plan with a click on the model or on the colour of a row, also on a piece of the quick preview while it is pulled apart; Ctrl, Cmd or Shift, or the switch "Select several" on a touch screen, selects more. The selected ones are lit up, and Escape or a click beside the model lets go of them. The body can be selected too.
- **Group** makes the selected parts one, with the name and colour of the largest. Parts that do not touch are refused, and the one that lies apart is named, so that a part never comes out in loose pieces. With the body among them, the others are not cut off.
- **Ungroup** gives back the same parts, names, connectors, gaps and corrections, also after More or Fewer parts, which never take a group apart. Where the group was corrected since, that stays with the part beside it.
- **Split this part** by colour, by shape, along a drawn line or with a straight cut. Only what works on that part is offered, with the number of parts, and a colour that is too thin or too small to print by itself is named before the cut, and so are parts that come out narrow. No other part changes. Each is one step of Undo.
- **After a cut** the same split is under "Go over the parts", and only what changed is cut again. "Join with" there makes two parts one.
- **The plan is kept with the model**, with its groups, names, locks and corrections, and is there again when the model is opened. Models kept before open as they did; a plan that cannot be read is left out. Steps to undo are not kept. "More ways to split" works out more or fewer parts, colours and shapes again.
- **A gap set by hand stays**, also where it is the same as the other gap of the fit test, and in the connector panel while the gaps of a test are in use. A plan with gaps for connectors printed on their side is there again when the model is opened.

## Test results

### 2026-12-28 - group parts and split one part

- **Unit tests** on a made-up doll: a group has all the skin of its parts and no other part gains or loses any; ungrouped it is the same to the last letter; a group stays whole at every number of parts tried; a line, a straight cut and a split by colour change only the one part. The list, the steps of Undo, locks, gaps, and a kept plan that is damaged or older.
- **Browser**, in Chrome: `group-parts.spec.ts` selects on the model and in the list, groups, changes the number of parts, reloads the page, opens the model again, ungroups, divides by a drag, and really cuts a plan with a group: its volume is that of its two parts together. Then a part is divided after the cut and only that is cut again. Light and dark, 768 to 1440 px, wide letters, axe.
- **Two private figures** of 0.44 and 0.71 million triangles, 150 mm tall: three parts of the hair made one in 1.1 s and taken apart again exactly as they were; whole at 6, 12, 20 and 30 parts asked for. A sleeve of each by colour: 7 parts, no triangle of another part changed, the first time in 8 to 12 s and in the background; along a drawn line in under 1 s. By colour, 3 and 5 of the 7 are narrow, from 1.7 and 2.3 mm wide, and that is said.
- What a narrow part by colour looks like, and the 3 mm it is told from: NOT TESTED in print. The line of a drawn cut is shown along the triangles; the cut makes it smooth.
