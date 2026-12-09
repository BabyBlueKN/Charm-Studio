# Font Licences

## Bút Lụa (planned default font)

Researched 2026-12-09 from https://nhatphuc.com/but-lua/ (page read; font file **not yet downloaded or inspected**).

| Item | Finding |
|---|---|
| Family | Bút Lụa, Regular 400. Vietnamese adaptation of *Parisienne* by Brian J. Bonislawsky (Astigmatic / AOETI). |
| Package | `But-Lua-1.0.zip`, 79 KB, v1.0 (page lists SHA-256 `cbeee0fdb408987488361178f57646cad19e04d6e8f6071aae0c095870ed66a7`). TTF + WOFF2 + OFL.txt. |
| Licence | SIL Open Font License 1.1. Commercial use and web embedding stated as allowed. |
| Redistribution | Allowed under OFL if the copyright notice and licence travel with the font; the font may not be sold by itself. |
| Reserved Font Name | "Parisienne". The adaptation is named "Bút Lụa", so we must not call it Parisienne. |
| Vietnamese | Publisher claims full Vietnamese incl. precomposed and combining marks, ₫. Publisher notes diacritics were AI-assisted and may be imperfect, and the original author has not endorsed the adaptation. |

**Decision (pending Phase 4):** bundling is permitted by OFL 1.1. In Phase 4 we will download the zip (with owner approval), verify the SHA-256, inspect the font tables (cmap coverage for Vietnamese, cap height, GSUB/GPOS cursive joins), ship it with `OFL.txt` and the copyright notice, and render a Vietnamese test sheet. If diacritics are faulty we report it rather than silently substituting another font.

Risk: the publisher says they will remove the font if the original author objects. We keep a pinned copy with its licence (OFL permits this) and support user-imported fonts.

## User-imported fonts
TTF/OTF/WOFF/WOFF2 imported by users are stored locally only and never redistributed. Parsing happens in a worker with size limits.

## Bundled UI font
The app UI uses the system font stack (no bundled UI font).
