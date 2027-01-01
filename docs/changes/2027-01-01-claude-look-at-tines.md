## Changelog

### "Look at these" knows of thin fins

- **A part that stands on fins is no longer said to be knocked over.** After slicing, the check judged such a part as if it stood alone. A made-up bowl on two fins got "May be knocked over", the same as without fins. Now the check is told of the fins, and of their sums.
- **The small bridges between fin and part are read in the sliced layers** (`readTines`). Where some end in the gap, the part says "Its fins hold less than drawn", and how many of how many. Where half of them or more do (`lookDefaults.tineBad`, a careful guess), it says "Its fins do not hold it", and whether the part stands is then asked of the part alone.
- Both rows tell, they do not hold up a file. Nothing was printed for this.
