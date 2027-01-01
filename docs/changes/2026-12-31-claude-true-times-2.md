## Changelog

### Fixed
- The grams and the time shown before slicing now count:
  - the prime tower up to the last change of filament, also when there is only one change high up, and as wide as Bambu Studio builds it for that height
  - the filaments of a purge piece on every layer it is printed on, also where its part has only one color
  - everything in a file that is higher than the first shape of its part, such as battlements on a purge piece
  - the brim once where the rings of two feet meet, not between narrow folds of a foot, and not in a hole the foot closes all round, unless the file asks for a brim there too
- Where another filament touches the part, its layers are counted closer to what Bambu Studio prints, and places too small for support are left out when the file says so.
- One way of working out the prime tower for A1, X2D and H3C.

## Test results

### Grams and time before slicing
- 2026-12-31, claude/true-times-2, against plates sliced with Bambu Studio. "Before" is the state with the closer print time. 55 plates known from that work: grams within 10 % on 31 (before 26), average off by 12.2 % (before 15.2 %); time within 10 % on 34 (before 33), average 10.3 % (before 11.4 %).
- 49 plates not used for that work; the prime tower's figures were mended after a first look at them: grams within 10 % on 32 (before 26), average 10.4 % (before 13.3 %); time 40 (before 38), average 7.1 % (before 7.5 %).
- 19 more, seen only once all was settled: grams within 10 % on 11 (before 9), average 10.6 % (before 12.7 %); time 9 (before 9), average 9.3 % (before 9.6 %), and the farthest off went from 18 % to 24 %.
- The closer print time was mended once more the same evening (ways round the walls). "Before" is from before that mend, everything else from after it.
- Still wrong: layers where a support filament touches the part are between 0.6 and 2.3 times the real number on nine plates with tree support, and a sixth of it on one with a grid. On the H3C a striped cup and a castle are 11 % and 21 % too short in time.
- All of it is measured against the slicer, not against a print.
