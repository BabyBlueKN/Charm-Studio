## Changelog

### 2026-12-22 The realistic picture shows the filament's real colour (W-23c)

- The realistic picture uses a neutral tone curve (Khronos PBR Neutral) in place of the film curve, which made colours pale. Its brightness is set on a grey card, not on a colour. The room that shiny parts reflect now stands upright, so fronts no longer reflect its dark floor.
- Finishes follow the filament product. Sparkle and Galaxy get small flakes that lie their own way, so some flash and most do not, in place of white squares.
- Close up, walls and slopes show soft layer lines at the layer heights of the print plan, finer bands included (0.2 mm where there is no plan). Level faces have none. The lines fade out before they come down to two pixels per layer, so they leave no false patterns.
- The normal 3D view is unchanged.

These are the maker's published screen colours. Comparing them with photographs of printed samples is still open: there are none yet.

## Test results

### 2026-12-22 W-23c true colour in the realistic picture (branch `claude/true-colour`)

Windows, Chrome, port 5183. Self-review only.

Flat swatches of Bambu PLA Matte, facing up, light studio, CIEDE2000 against the catalogue colour (0 is the same; about 2 can just be seen side by side):

| Colour | Catalogue | Before, above | After, above | Before, side | After, side |
|---|---|---|---|---|---|
| Ivory White | #FFFFFF | 3.7 | 2.9 | 3.7 | 2.9 |
| Charcoal | #000000 | 6.5 | 1.2 | 9.3 | 1.8 |
| Nardo Gray | #757575 | 16.4 | 0.9 | 16.7 | 0.9 |
| Bone White | #CBC6B8 | 7.0 | 1.3 | 7.0 | 0.9 |
| Scarlet Red | #DE4343 | 12.6 | 2.2 | 13.2 | 1.8 |
| Lemon Yellow | #F7D959 | 11.2 | 1.6 | 11.5 | 1.6 |
| Grass Green | #61C680 | 12.4 | 1.0 | 12.6 | 1.1 |
| Marine Blue | #0078BF | 16.8 | 2.0 | 16.7 | 1.6 |
| Mandarin Orange | #F99963 | 14.8 | 1.8 | 14.8 | 1.8 |
| Sakura Pink | #E8AFCF | 12.6 | 0.6 | 12.6 | 0.8 |
| Latte Brown (skin tone) | #D3B7A7 | 9.7 | 1.3 | 9.9 | 1.2 |
| Plum | #950051 | 11.8 | 1.6 | 12.1 | 1.4 |
| **Mean** | | **11.3** | **1.6** | **11.7** | **1.5** |

- Twelve other finishes (basic, PETG, silk, metal, galaxy, sparkle, glow, wood, carbon, marble): mean 22.1 before and 2.6 after from above, 14.7 and 3.9 from the side. Metal changes most with the view (Iridium Gold 4.5 and 12.3). Surfaces turned from the light are darker, as in a photograph.
- Layer lines: 51 lines for 51.0 layers of 0.2 mm, 25 for 25.5 of 0.4 mm; none on the top. At six distances from 2.8 to 0.4 pixels per layer, the largest slow wave is 0.5 of 255 levels. Without the fade it is 1.5, and the test (limit 0.6) fails.
- Normal view, two sides: performance mode is identical to the byte. Quality mode differs in under 100 of 3.8 million values by 1 level, as two runs of the old code also do.
- Goat set, 1600 by 900 window: orbit 60 frames a second before and after (the display's limit). One picture sample takes about 1.7 to 1.9 ms before and after, once warm; no difference beyond the noise.
- `e2e/photo-colour.spec.ts`: all five tests fail on the old code. `COLOUR_LOG=1` prints the tables and `SHOTS=<folder>` saves the pictures.
