## Changelog

### Print shows the same from every tile

A split 3D model that was open in Edit was printed by the page for own shapes: with the printer, the nozzle and the filaments of that design, and not with those chosen for the model. The same figure could so get a 0.2 mm nozzle and filaments of other brands, only because Edit was open before. Now Print shows the parts of the model from every tile, with one printer, one nozzle and one set of filaments, also when it is chosen in the row of open designs. What was changed in Edit comes along; when a split would have to be made again, the question about it comes first, as in the other tiles.

Exact shapes and cookie designs are printed as before. So is a project file that brought print settings of its own, while those are in use.

## Test results

### Print from Prepare, Edit, Split, Paint and Join

`e2e/print-same.spec.ts` opens Print from all five tiles, from Edit also before the model has arrived there, and compares the parts, the printer, the nozzle and the filaments, with a nozzle and a filament chosen by hand. Before the repair Print from Edit had another nozzle (0.2 instead of 0.6 mm) and three other filaments. Two more tests cover a part turned in Edit, with both answers to the question, and a model beside a design of exact shapes.
