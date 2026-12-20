## Changelog

### 2026-12-20 A more compact 3D Editor tool panel

- **Owner, 2026-12-20:** "The left side tool panel can definitely be more compact."
- Each tool's icon now sits beside its word in short 26 px rows, with 22 px group headings. All groups, including Measure, now fit without scrolling on a 908 px high window; before, the panel needed 753 px and scrolled.
- The panel is 160 px wide instead of 144, so every word fits in full. The Workplane tool is now called **Surface**, which says what it does ("Build on another surface"); its tooltip is unchanged.
- A menu that opens to the right of the rail, such as a hidden group's tools, now opens beside the whole rail, so it never covers the button next to its own.

## Test results

### 2026-12-20 Compact tool panel, Chrome

- `tabs`, `a11y`, `workspaces`, `way-up`, `quick-moves` and `simple-properties` passed (26): every tab fits, contrast passes in both themes, and a hidden group's menu keeps working.
- Measured in the app: the panel's content height equals its visible height (634 px), and no word is cut off.
- ESLint on the changed file passes.
