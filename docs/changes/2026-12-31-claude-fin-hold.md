## Changelog

### A thin fin with level tines, as a hold for a part that is tall on little (not used in the app yet)

- New: `finFor` in `packages/bambu3mf/src/fin.ts` makes a thin fin that stands on the plate beside a part and is tied to it by small level tines. It is one function, so that a test plate and later the Print tab build the same shape.
- The fin stands in an upright plane through a spot on the part, along a level way out of it. Its edge toward the part keeps its room in every layer and never comes back toward the part higher up, so the fin needs no support. Only its foot is wide: a flat oval on the plate that keeps clear of the part.
- The tines lie level with the plate, also where the face leans. Each is some whole layers, and in each layer it ends where that layer of the part is. A tine that would be longer than `spanMm` is left out. With `intoMm` above 0 a tine runs into the part and is joined to it; with a small value it only touches.
- Numbers in `packages/defaults` (`finDefaults`): fin 0.86 mm thick (two lines), 0.7 mm from the part, tines 0.6 mm wide and 0.4 mm high, the first with its top at 2 mm, then every 4 mm, up to 0.8 of the part's height, 0.6 mm into the part; foot 8 mm wide, 0.4 mm high, 0.8 mm clear. `thinTine` and `touchTine` are other tines for the test plate. **All are first guesses with no source, and nothing was printed.**
- Nothing in the app calls it yet.

## Test results

### The fin with level tines
- 7 new checks pass (`packages/bambu3mf/test/fin.test.ts`): 12 tines on a post 60 mm high at the heights asked; nothing but the tines nearer to the part than the room; the foot wide, low and clear; a face that leans outward is followed and the tines stay on layers; a face that leans away is never followed back, and a tine that would be too long is left out; the same fin when part and place are turned; none where no tine finds the part.
- Sliced with Bambu Studio 2.9.2 for an A1 (0.4 nozzle, 0.2 mm layers), on a plate of eight samples: every tine was drawn across its gap in each of its layers, and no support line was made. With 0.6 mm into the part, one outer line ran round part, tine and fin; with 0.2 mm, part and tine stayed two outlines that press together, so 0.6 is the value. A thin shape is drawn as a loop, so a tine is two passes side by side and not one line in one direction.
- Not printed. Whether a fin holds a part, comes off by hand and what mark it leaves is not known.
