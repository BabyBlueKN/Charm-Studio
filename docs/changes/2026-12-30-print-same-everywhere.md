## Changelog

### Print shows the same from every tile

A split 3D model that was open in Edit was printed by the page for own shapes: with the printer, the nozzle and the filaments of that design, and not with those chosen for the model. The same figure could so get a 0.2 mm nozzle and filaments of other brands, only because Edit was open before. Now Print shows the parts of the model from every tile, with one printer, one nozzle and one set of filaments, also when it is chosen in the row of open designs. What was changed in Edit comes along; when a split would have to be made again, the question about it comes first, as in the other tiles.

The design itself is printed as before when it is more than that one model: several models that were never split, a shape beside it, a support, brim, seam or other print setting chosen for the design or a part, a project file with print settings of its own in use, or a model without colours. So parts are never joined and no choice is left out without a word. Exact shapes and cookie designs are printed as before too.

## Test results

### Print from Prepare, Edit, Split, Paint and Join

`e2e/print-same.spec.ts` opens Print from all five tiles, from Edit also before the model has arrived there, and compares the parts, the printer, the nozzle and the filaments, with a nozzle and a filament chosen by hand. Before the repair Print from Edit had another nozzle (0.2 instead of 0.6 mm) and three other filaments. Two more cover a part turned in Edit, with both answers to the question, and a model beside a design of exact shapes. The others make sure that two models side by side stay two parts, also after a look at Prepare, that a support set in Edit is in the saved file, that a file without colours can be printed from Edit, and that a split model is known again after a reload, while a shape added to it stays a part of its own.
