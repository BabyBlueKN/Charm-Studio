## Changelog

### Menus

- Every menu looks and works the same: a picture, the name, a few words where the name is not enough, and the key. A choice that cannot be used says why ("Click a part first").
- Right-clicking a part now also offers **More sizes**, **Colour** and **Mirror**, and with several parts **Line up** and **Space evenly**, as submenus.
- **Line up** shows pictures of left, middle and right (front and back, bottom and top) instead of X, Y, Z, Min and Max. The last part picked can stay in place.
- **Create** offers the same four starts in every tab, each with a short explanation.
- **Export** says what each file is for. **Look from** has the left side too. The picture quality is called Fast, Smooth or Like a photo.
- The Combine and Arrange buttons on the left rail are gone: the bar above has the same tools. If you hide a group from the bar, it appears on the left rail. Round, Bevel, Hollow and the repeats are in the bar only; the pen button keeps the sketch tools.
- One name for one thing: Copy (was also Duplicate), Join (Group), Split up (Ungroup), Show everything (Fit all, See everything), Edit the picture (Edit artwork).
- Menus work with the arrow keys everywhere; Right opens a submenu, Left closes it. They always stay inside the window.

## Test results

### One menu style, 2026-12-16

- `apps/web/e2e/menu.spec.ts` (Chrome): menus under buttons and right-click menus by mouse and by keys, submenus on either side, a submenu inside a submenu, the reason on a choice that cannot be used, a colour as one undo step, lining up with and without the last part in place. Every menu in both tabs fits 1024 × 640 and has no WCAG A/AA violations, light and dark.
- `apps/web/e2e/tabs.spec.ts`: groups hidden from the bar are on the left rail, and a menu opened there keeps its group open.
- Full browser suite: 182 passed. Menu, welcome and properties tests also with a wide font. Unit tests: 904 passed. Typecheck, lint and build clean.
- Not tested: other browsers, a touch screen, a screen reader.
