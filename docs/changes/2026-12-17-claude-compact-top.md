## Changelog

### More room for the design (owner, 2026-12-17)

- The top bar, the open designs and the steps of the Cookie Cutter take 106 px instead of 144. Each step is one line; a finished step shows its tick, and a screen reader still hears "Done".
- The parts list is a window of its own at the right edge, with a pin. Unpinned it waits behind a button, opens from it, and closes with a click elsewhere or Escape. Its width can be dragged and is kept.
- The properties slide out beside the list when a part is chosen and go away when nothing is; the list itself does not move. In the 3D Editor they can still be kept closed. The panel for nothing chosen is gone: its grid and turning steps are in Settings, and "Build on the plate again" is under the list while another surface is in use.
- The tool bar of the Cookie Cutter is 60 px wide instead of 76, with lower buttons; the tools of the 3D Editor are lower too.
- The realistic view makes a picture only when "Make the picture" is pressed. Until then, and after the view or a part changes, it shows the working view. Its choices are in a bar above the view, so they cover nothing, with a button back to the normal view.

## Test results

### More room for the design (2026-12-17)

- New Chrome test for the pin; the tests of the panels and of the realistic picture follow the new behaviour. Checked at 1440 and 1024 px, light and dark.

## Compact properties (owner request, 2026-12-17)

- Section headings 36 px instead of 52, number boxes 32 px instead of 38, smaller gaps and hints; still at least 12 px text and 32 px controls.
- A number with a slider takes one line (name, slider, box); on a narrow panel the slider goes under.
- The properties lie over the right edge of the view instead of shrinking it; the view cube and bars step aside.
