## Changelog

### Split it for me: the left one of two alike comes first
- Of two parts that are alike, as the two sleeves of a figure, the left one is now always named, cut and given up before the right one. Until now the smaller one went first, and a model that lay 0.003 mm elsewhere could come out with the sides the other way round, and the cuts after that differ. Two are alike when their skin differs by less than a tenth and their height and width by less than 3 % of the height of the figure, and they lie on two sides of it: a front and a back are no pair. Everything else keeps its order by size. Two parts no longer get the same name when one of them comes with a number. Splits that were kept open as they were.

## Test results

### Split it for me: the left one of two alike comes first
- `shapePlan.test.ts`: on a made-up doll with one side larger, and then smaller, by 0.2 % the plan has the same parts in the same order, the left one of each pair first, and the same of two is given up first. It failed before: the sleeves changed places. Parts that are not alike keep their order by size, and so do the front and the back of a shirt, wherever their middles lie.
