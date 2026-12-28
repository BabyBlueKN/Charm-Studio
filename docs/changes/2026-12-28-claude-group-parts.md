## Changelog

### 2026-12-28 - 3D Splitter - Group parts and split one part, before anything is cut

- **Select parts** of a plan with a click on the model or on the colour of a row; Ctrl, Cmd or Shift, or the switch "Select several" on a touch screen, selects more. The selected ones are lit up, and Escape or a click beside the model lets go of them. The body can be selected too.
- **Group** makes the selected parts one, with the name and colour of the largest. Parts that do not touch are refused, and the one that lies apart is named, so that a part never comes out in loose pieces. With the body among them, the others are not cut off.
- **Ungroup** gives back the same parts, names, connectors, gaps and corrections, also after More or Fewer parts, which never take a group apart. Where the group was corrected since, that stays with the part beside it.
- **Split this part** by colour, by shape, along a drawn line or with a straight cut. Only what works on that part is offered, with the number of parts, and a colour that is too thin or too small to print by itself is named before the cut. No other part changes. Each is one step of Undo.
- **After a cut** the same split is under "Go over the parts", and only what changed is cut again. "Join with" there makes two parts one.
- **The plan is kept with the model**, with its groups, names, locks and corrections, and is there again when the model is opened. Models kept before open as they did; a plan that cannot be read is left out. Steps to undo are not kept. "More ways to split" works out more or fewer parts, colours and shapes again.

## Test results

### 2026-12-28 - group parts and split one part

- **Unit tests** on a made-up doll: a group has all the skin of its parts and no other part gains or loses any; ungrouped it is the same to the last letter; a group stays whole at every number of parts tried; a line, a straight cut and a split by colour change only the one part. The list, the steps of Undo, locks, gaps, and a kept plan that is damaged or older.
- **Browser**, in Chrome: `group-parts.spec.ts` selects on the model and in the list, groups, changes the number of parts, reloads the page, opens the model again, ungroups, divides by a drag, and really cuts a plan with a group: its volume is that of its two parts together. Then a part is divided after the cut and only that is cut again. Light and dark, 768 to 1440 px, wide letters, axe.
- NOT TESTED in print.
