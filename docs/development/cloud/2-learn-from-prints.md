# 2. Learn from every print (W-72)
Read `docs/design/LEARNING.md` in full: its rules hold (stays on the person's computer, proposed and shown, never changes the cookie standard, little data is little). A pull request each:
1. **How it printed**: one question after a print with big buttons (good, loose, too tight, came off the plate, support hard to remove, ugly surface), per part when wanted, never nagging. Kept with printer, nozzle, filament, layer height, brim, support, connector and way up.
2. **Connector fit**: these answers and the fit test propose the gap for this printer, nozzle and filament, with the reason and how many prints it rests on.
3. **Minutes and grams**: the person may type what a print really took; the estimate for this printer is corrected step by step. Only a hook in `packages/bambu3mf/src/estimate.ts`: another agent corrects it.
4. **Warnings that are right**: a part like one that came off or tore before gets a hint with what helped.
Tests with made-up histories, also contradicting and very few answers. Saved data gets a version and a migration.
