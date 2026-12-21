## Changelog

### 2026-12-21 No-support fixes for parts made in Charm (W-62c)

- **Overhang edges** for a bevel (chamfer): a new edge choice, "Overhang edges", with the tooltip "Edges under parts that stick out, the way the part lies on the plate. Slanted at 45°, they print without support." It picks every sharp edge of a face that points down more than 45° from vertical, all along the edge, in the part's printed orientation (its own turn and mirroring and those of the groups it is in), except the edges on the plate. In an inside corner (under the arms of a T) OCCT's chamfer adds a 45° gusset; on an outside edge of a ledge it cuts a 45° slope. Where an outside edge meets such an inside corner at a corner (the side edges of a T's arm), the outside edge is left as it is: chamfering both there made an invalid solid in OCCT, and the gusset is what holds the part up. A chamfer OCCT itself finds invalid is reported as an error, never used. If nothing sticks out (a box standing on the plate), nothing changes and nothing is reported. A flat underside wider than the two chamfers still needs support between them; the hint says so.
- A **fillet** refuses Overhang edges with a reason: a rounded edge still ends in a level, flat underside. The choice is not offered for fillets.
- **Teardrop**: a new basic shape (Add → Basic shapes), a round shape with a pointed top lying along X, point up: diameter 10, length 20, point angle 45° from vertical (30 to 60). It works as a solid or a hole.
- **Make it a teardrop hole**: a button under Dimensions on a cylinder that is a hole. A round hole lying flat (axis within 1° of level, the way it prints) becomes a teardrop of exactly the same diameter and length, on the same axis and middle, point straight up, in one undo step; only the point above the circle is cut away as well. It is dimmed with the reason for a hole that stands upright (no support needed), is tilted, is oval, has extra shaping, is locked, or is part of a cookie set.
- Neither fix is offered on cookie parts (stamps, cutters, handles, lock parts); their shape and print position follow the standard. A saved file with an overhang chamfer on one is refused.
- All values are in `modelingDefaults.overhang` (45°, 0.01 mm plate tolerance, 1° smooth edge, 1° level tolerance) and `primitiveDefaults.teardrop`. The assistant's 3D Editor tool knows the teardrop shape.
- Design format: schema 25. The teardrop shape and the `overhang` edge choice are new; older projects open unchanged.

## Test results

### 2026-12-21 No-support fixes (W-62c)

- Pending CI. Not run here: no packages are installed in this workspace, so typecheck, lint, unit and browser tests ran only in GitHub CI.
- Not done: slicing a part with an overhang chamfer or a teardrop hole in Bambu Studio, or printing one. Whether 45° prints cleanly without support on the owner's printers is the usual rule of thumb, not measured here.
