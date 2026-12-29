## Changelog

### Our own supports only when chosen

- The supports that Charm Studio makes itself (small props, the brace of a shell, the support a leaning part rests on) are no longer put under a part by themselves: in prints so far they were hard to take off and left rough skin. A part lies the way that needs no support, else with a brim, else the slicer's support holds it.
- Who wants ours ticks "Also with small props of our own", or chooses it for one part. Beside it stands what was seen in print. It is no longer offered as a fix, and not at all for parts of 15 mm or less.
- A design saved before with our supports opens with them. The app cannot tell whether they were chosen or came by themselves.
- The slicer's support for figures now starts at 30 degrees, and its lines on top lie 0.5 mm apart.

## Test results

### 2026-12-28, our own supports only when chosen

- `goals`, `holding`, `holds`, `recipe`, `supportUndo` and `cradle` tests: the usual choice has nothing of ours in it, a design with the old choice keeps it, small parts are not offered it. The browser tests of the Print tab follow the new words.
- What our support cost before, on shapes made for it, sliced in Bambu Studio 02.09.02.65 (A1, PLA Basic). A thin arm: 0.7 g and 13 min without support, 2.2 g and 17 min with ours, 1.2 g and 15 min with the slicer's tree support. A curved shell on its edge: 7.8 g and 35 min, 15.2 g and 73 min, 8.5 g and 38 min. A table: 4.2 g and 20 min, 10.7 g and 29 min, 6.0 g and 28 min.
- Nothing printed.
