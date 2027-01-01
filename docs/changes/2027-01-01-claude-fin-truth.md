## Changelog

### Fins: said honestly where they do not hold, and their marks count

- **Where fins were asked for but would not hold the part with the layers that were chosen, "Position for me" says so at the part itself** ("May fall over", and why) instead of "Thin fins beside it hold it". Our support and a cut are then offered there. Before, only the check further down said that it falls.
- **The side for fins is now chosen with the layers of this print**, not with the usual 0.2 mm ones.
- **The marks of the tines count when sides are compared**: each one that ends on skin that is seen later counts as 2 mm² of marks (`finDefaults.hold.markMm3`), as the marks of support do. A tine on a hidden face counts nothing. A careful guess, not printed.
- **A part that once had fins and is laid another way is judged by how it lies now** (`helpedBy`): with a joined foot it says "Good, with a foot", and the foot is not offered again.
- What is said of how a part lay before is now also right where it stood on fins or needed a foot.
- **`readTines` reads tines in layers of any height** (along the shape, or fine ones from a height up), and takes nothing from the layers of another object.
- Sliced with Bambu Studio 2.9.2 to see whether tines survive other layers (a made-up bowl on two fins, 32 tines, A1, 0.4 mm nozzle). Every tine crosses the gap. Plastic in the weakest tine: even layers 0.30 mm², fine ones from 40 mm up 0.30, along the shape 0.27, as fine as they get 0.22, up to 0.28 mm thick 0.17. Nothing was printed.
