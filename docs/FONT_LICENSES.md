# Font Licences

## Bút Lụa (default font, bundled)

Bundled at `apps/web/public/fonts/but-lua/` together with `OFL.txt`, `FONTLOG.txt` and `FONTLOG-Parisienne.txt` from the publisher's package.

| Item | Finding |
|---|---|
| Source | `But-Lua-1.0.zip` from https://nhatphuc.com/but-lua/, downloaded by the owner by hand on 2026-12-10 (the site refused automated downloads, and that was not worked around). |
| Package hash | SHA-256 `cbeee0fdb408987488361178f57646cad19e04d6e8f6071aae0c095870ed66a7`, equal to the hash published on the page (checked with `sha256sum`). |
| Bundled file | `ButLua-Regular.ttf`, 69,200 bytes, SHA-256 `26463060b8b28c06edd71fb56929820c2dd112f03f11f0d39de15feafbe98303`. The WOFF2 copy is not shipped (HarfBuzz reads TTF). |
| Name table | Family "But Lua", Regular, "Version 1.000". Copyright © 2012 Brian J. Bonislawsky DBA Astigmatic (AOETI), Reserved Font Name "Parisienne". Licence: SIL OFL 1.1. |
| Licence | SIL Open Font License 1.1: bundling and redistribution allowed with the copyright notice and licence; it may not be sold by itself. The app never calls it "Parisienne". |
| Metrics | 2048 units/em; OS/2 cap height 1558 (used for the 10 mm capital height), x-height 723, ascender 2022, descender −915. 474 glyphs, 469 code points. |
| Vietnamese | All 146 Vietnamese letters plus ₫ are in the cmap (checked by the app's own coverage test). GSUB: aalt, ccmp, frac, liga, ordn, sups. GPOS: kern, mark (diacritics are positioned by HarfBuzz; text typed as base letter + combining marks renders the same as precomposed text). |
| Test sheet | `docs/test-sheets/but-lua-vietnamese.svg` / `.png`, rendered with the app's own engine (`npx tsx tools/validate/vietnamese-sheet.ts`): every letter, the NFD form, and sample words. Reviewed by eye by Claude: marks sit above/below the right letters and nothing collides. The publisher says the diacritics were AI-assisted; the owner looked at the sheet on 2026-12-10 and found it fine. |
| Note for makers | Like the Parisienne it comes from, the capital H has a flourish below the baseline, so a word's ink is taller than the 10 mm capital height. Hairlines are about 0.3 mm at 10 mm capitals, below the 1 mm minimum stroke; the app warns and offers a larger letter height (thickening is opt-in). |

Risk: the publisher says they will remove the font if the original author objects. We keep a pinned copy with its licence (OFL permits this) and support user-imported fonts.

## DejaVu Sans (bundled second font)

`apps/web/public/fonts/dejavu-sans/DejaVuSans.ttf` from the npm package `dejavu-fonts-ttf` 2.37.3, with its `LICENSE`. Bitstream Vera licence (free to use, modify and redistribute; may not be sold by itself; modified versions must be renamed) plus public-domain DejaVu changes and the Arev glyphs' licence. Used as a clean sans-serif choice and as the fallback in tests.

## Eight fonts for names (bundled 2026-12-15)

From the Google Fonts repository (https://github.com/google/fonts, commit `99c71a05dd6b9e1224bd42d3ecef52ad91f72f65`, folder `ofl/`), downloaded with the owner's approval. All are under the SIL Open Font License 1.1; each folder holds the unmodified font and its `OFL.txt` with the copyright notice. They may not be sold by themselves, and changed versions may not use a reserved font name (Quicksand has one).

| Font | File | Upstream folder | Weight drawn | SHA-256 |
|---|---|---|---|---|
| Baloo 2 | `baloo-2/Baloo2-wght.ttf` | `baloo2` | 700 | `d47a6852548059b1db49a1319d06d499d546c3fa2237cf9eee9c43c8abb025c2` |
| Nunito | `nunito/Nunito-wght.ttf` | `nunito` | 800 | `bb55a5ca5c2042335b3991af27c4d0705d0ef41cac6164ac737fd8f2a1e85207` |
| Quicksand | `quicksand/Quicksand-wght.ttf` | `quicksand` | 700 | `39c9b64223561f56aaff6062a6f04063c4fc86809ad6768722c06614d977e1cc` |
| Grandstander | `grandstander/Grandstander-wght.ttf` | `grandstander` | 700 | `fbc7d1d934e6aa7842f7e8420cd833eca9eb123d61880075eec68751369e2f13` |
| Mali | `mali/Mali-Bold.ttf` | `mali` | Bold file | `3e2f421036c3f91eb5ef34650a5cd2116c737a542147769437a9856a455d4462` |
| Itim | `itim/Itim-Regular.ttf` | `itim` | Regular | `9164d7eb92ca717b53b07193e3445c96782222d24215151b8d2851b576b17645` |
| Patrick Hand | `patrick-hand/PatrickHand-Regular.ttf` | `patrickhand` | Regular | `0f173b3e6cb6d1af25babf7f0057c5ac4ee11f9992b0469bb817e967ef4ad0fc` |
| Pacifico | `pacifico/Pacifico-Regular.ttf` | `pacifico` | Regular | `5b6c0d5334a7bf77dea52b975c5a0c408878c0f7115ed5b6fb151f634b7bf701` |

Baloo 2, Nunito, Quicksand and Grandstander are variable fonts: one file holds all weights and the app draws the one in the table. Every Vietnamese letter and ₫ is covered in all eight (`packages/typography/test/bundledFonts.test.ts`).

## User-imported fonts
TTF and OTF files imported by users are stored only in this browser (IndexedDB database `web-cad-fonts`, keyed by the file's SHA-256) and are never written into project files or exports; projects store the generated letter outlines, so they open without the font. Parsing happens in the text worker with a 30 MB size limit. WOFF and WOFF2 are refused with a message (HarfBuzz cannot read them). The import screen reminds users to check the font's licence.

## Bundled UI font
The app UI uses the system font stack (no bundled UI font).
