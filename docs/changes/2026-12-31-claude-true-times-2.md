## Changelog

### Fixed
- The grams and the time shown before slicing now count:
  - the prime tower up to the last change of filament, also when there is only one change high up, and as wide as Bambu Studio builds it for that height
  - the filaments of a purge piece on every layer it is printed on, also where its part has only one color
  - everything in a file that is higher than the first shape of its part, such as battlements on a purge piece
  - the brim once where the rings of two feet meet, and not between narrow folds of a foot
- Where another filament touches the part, its layers are counted closer to what Bambu Studio prints, and places too small for support are left out when the file says so.
- One way of working out the prime tower for A1, X2D and H3C.

## Test results

