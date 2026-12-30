# Bambu Lab H3C: what is known, and from where

Read on 2026-12-29, before one was here. Sources: **[P]** the profiles of the installed Bambu Studio (`resources/profiles/BBL`, version 02.09.00.89; the copy that updates itself has the same values for this machine), **[S]** its `resources/printers/N10.json`, **[F]** the maker's [H3C FAQ](https://wiki.bambulab.com/en/h3c/manual/faq), **[A]** its [AMS 3H page](https://wiki.bambulab.com/en/ams3/manual/workflow-and-features), **[M]** its [guide for more AMS units](https://wiki.bambulab.com/en/h3c/manual/ams-connection-guide), **[N]** its [guide for mixed nozzle sizes](https://wiki.bambulab.com/en/h3c/manual/mixed-nozzle-size-printing), **[G]** G-code that the installed Bambu Studio made from files of this app (`tools/bambu/nine-tools.ts`).

| What | Value | Source |
|---|---|---|
| Name, model id | Bambu Lab H3C, N10 | P, S |
| Settings ids | GM060 (0.4 mm), GM061 (0.2), GM062 (0.6), GM063 (0.8) | P |
| Bed | 330 x 320 mm, no area kept clear in the profile | P, F |
| Height | 325 mm | P, F |
| Plates | Textured PEI is the usual one. Not in the profile: Cool Plate, Smooth PEI / High Temp, 3D Effect. Plates of the H2C and A2L are not recommended: about 2 mm beside the rack | P, F |
| Nozzle sizes | 0.2, 0.4, 0.6, 0.8 mm, hardened steel | P, F |
| Tools | nine, one at a time on the head; for the slicer one extruder with nine nozzles | P (`extruder_max_nozzle_count` 9, `handle_hotend_as_extruder` 1), S |
| As it comes | eight tools for 1.75 mm filament, all 0.4 mm; tool 8 is for 2.85 mm TPU only. So **eight** colors of PLA; the ninth needs another tool that is bought apart | P (`default_nozzle_volume_type`), F |
| Which slot feeds which tool | the AMS 3H has nine slots, and a tube of its own leads from each to the tool of the same number | F, A |
| Drying | slots 6 and 8 only, up to 85 °C | F, A |
| Taking filament out | by hand, the AMS 3H does not wind it back | A |
| More colors | up to 24 with older AMS units and a buffer: they all feed tool 1, so colors there are flushed as on other printers | F, M |
| Between two tools | a small amount on the prime tower, "eliminating the need for extensive purging". The maker still wants the tower | F |
| Time of a change | 15 s to load, 28 s to take out, 4 s for the tool in the profile; "as little as about 6 seconds" by the maker | P, F |
| Room for the head, one object after another | 95 mm around a part, rod 26 mm above the nozzle and 56 mm from it, lid 172 mm | P |
| Mixed nozzle sizes in one print | possible, in a mode of its own in Bambu Studio; layer heights then follow the nozzle (height x size / 0.4) | N |
