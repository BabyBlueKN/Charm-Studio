## Changelog

### 2026-12-29 A long name on the phone is ready sooner

- Letters that are too thin are made thicker in two ways, and the second one counts only when the first does not fit. Both are now worked out at the same time. The cookie is exactly the same as before. "Happy Birthday Emma" is there about 2 seconds sooner.
- No size of the cookie standard was changed.

## Test results

### 2026-12-29 A long name on the phone is ready sooner

- Unit tests (`prepare.test.ts`): both ways begin at once, the first is taken when it fits, also when the second was ready sooner, and nothing goes on when the cookie is no longer wanted.
- 16 names at 45, 65 and 90 mm, prepared the old way and the new way in Chrome: all 48 are the same in every number. Among them are names that take the first way, the second and neither.
- Times on GitHub's computers at phone size, before and after in turns, four times each, from "Use this name" to the parts in 3D. "Happy Birthday Emma": 8.6 s before and 6.8 s now for the first cookie of a visit, the slowest 11.3 s and 9.1 s; 5.8 s and 4.2 s for a later one. "Love You": 6.6 s and 5.7 s. "Mia" takes 4.4 s as before.
- Not measured on a real phone.
