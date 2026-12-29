# 9. Less filament thrown away when colors change (W-70d)
Read W-70d in `docs/management/WORKSPACE_REDESIGN.md` and `docs/design` about the Print tab.
1. For a plate with several colors: how many color changes, minutes and grams they cost, and which part or height causes most of them, in one line, details behind "?".
2. Offers with numbers, never done by itself: turn this part (changes lie low), put this color on another plate, print one after another. Each shows minutes and grams before and after, and has Undo.
3. Fine layers only where a surface is shallow and seen; the rest at normal layers. Show the time won.
4. No support made by the slicer, nothing on the second nozzle of the X2D, no filament but PLA: these are rules of the owner.
5. The way printing time and purge are counted is in work in pull requests 398 and 409: use their functions, do not write a second count. Say "about" until a real print confirms a number.
6. Tests with made-up parts, a browser test in both themes, labelled pictures.
