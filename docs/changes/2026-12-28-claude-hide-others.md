## Changelog

### A switch that hides the other parts while you cut
"Hide other parts" is on by default and stands right in the tools that cut by hand. It now works for every cut made by hand, also "Split off an object" and "Cut straight" in the side panel, and the choice is remembered. It takes the place of "Show the other parts". Parts you hid yourself stay hidden.

## Test results

### Hide other parts
* The choice is kept when the page is opened again. `apps/web/src/split/onlyPart.test.ts`.
* In the browser: hidden for an object and for a straight cut from the side panel, back when the cut is left, all shown with the switch off, also after a reload. `apps/web/e2e/hide-others.spec.ts`.
