## Changelog

### 2026-12-19 Ready-made library complete: 92 of 92 (W-28)

- **50 new shapes**, drawn with the image model through Codex account 2 and traced with the picture import steps:
  - animals: llama, ladybug, bee, fox, hedgehog;
  - baby: onesie, bottle, pram, rattle, baby foot, bib, pacifier, stork, baby feet;
  - party: birthday cake, cupcake, balloon, party hat, gift, ice cream, number 1, crown, donut, lollipop;
  - wedding: dress, tuxedo, cake, rings, champagne glasses, diamond;
  - nature and food: flower, tulip, leaf, sun, moon, rainbow, mushroom, apple, strawberry, watermelon, cactus;
  - everyday: house, car, rocket, T-shirt, graduation cap, pencil, football, coffee cup, speech bubble.
- The lead checked every shape by eye on a contact sheet for the cute style.
- **Three redrawn**, because the import refused them:
  - **Ornament** (shipped in batch 1): the hanging loop made the cutter impossible at its size. It is now drawn without the loop and with a wide cap.
  - **Champagne glasses:** thin stems and a narrow gap meant the cutter rim could not be joined. They are now drawn as one solid shape with short thick stems.
  - **Birthday cake:** its first drawing had a spot 0.06 mm wide. It was redrawn.
- `tools/library/catalog.json`: new drawing instructions for the ornament and the champagne glasses.

- **Long names fit their tiles:** a library name could spill out of its tile when the font was wider, as in CI ("Champagne glasses"). The label now never grows wider than its tile, and in the simple Add panel names wrap onto two lines instead of being cut off.

## Test results

### 2026-12-19 Library batch 2, Chrome

- **Every shape tried in the import preview** (a one-off script, not kept in the suite): 89 of 92 could be added. The ornament, champagne glasses and birthday cake were refused, then redrawn, and now all three are added and reach 3D (ornament 2.8 s, birthday cake 3.7 s, champagne glasses 4.1 s).
- **Time from click to stamp and cutter in 3D** (target under 10 s): llama 3.4 s, wedding dress 2.9 s, ice cream 4.7 s, stork 2.6 s, mushroom 3.0 s, rainbow 3.0 s, football 2.1 s.
- `cookieLibrary.test.ts` passed (3).
- `cookie.spec.ts` (library), `simple-welcome.spec.ts` and `save-extras.spec.ts` passed.
- **NOT RUN:** printing or baking any of these shapes.
- The simple-properties, simple-start and cookie tests passed (33), including with letters widened by 1.5 px to imitate CI's wider font.
