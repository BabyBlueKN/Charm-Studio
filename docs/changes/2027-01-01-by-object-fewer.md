## Changelog

### Fixed

- Plates printed one color after another: two parts may share a plate corner to corner. Two plates were asked for where the way between the corners was long enough for the print head.
- Objects that are equally high are printed filament by filament, so that no change of filament is made for nothing.
- A long part that fits the plate only at an angle between two steps of 5 degrees is turned to that angle, instead of being called too large.
