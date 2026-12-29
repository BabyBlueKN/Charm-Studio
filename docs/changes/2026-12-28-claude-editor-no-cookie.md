## Changelog

### The 3D Editor is for 3D models only
- The Add panel of the 3D Editor opens on the basic 3D shapes. The cookie library and stamp artwork are there only when the open design has a stamp, below the 3D shapes.
- "Cookie cutter" is gone from its Create menu and "Make a cookie cutter" from its start card. The Cookie Cutter tab makes cookies, with all its tools as before.
- Text in the 3D Editor makes 3D letters straight away, with their height at the top. In a design with a stamp it still offers text for the stamp.
- A drawing in the 3D Editor offers "Make a cookie cutter", and Layouts the cookie cutter steps and "Artwork editing", only in a design with a stamp. Who has switched the steps on keeps them, with the cookie tools they lead to.
- A cookie design opened in the 3D Editor can still be changed in full.

### A neutral dark theme with one green accent
- The dark theme is near-black without a blue tint, and buttons, choices and links are green. The 3D views, their plate and grid, the part chosen in the 3D Splitter, the 2D picture view and the phone view follow it.
- News and "Bridge that holds" on the print check stay blue in the dark theme, so that green is not taken for "good" beside orange and red.
- Size lines on a part can now be read in the dark theme. They were dark blue on dark.
- The light theme has not changed.

## Test results

### The 3D Editor is for 3D models only (2026-12-28)
- New browser tests: the empty 3D Editor shows no word and no tool about cookies on its start card, in Create, Add, Text, Sketch and Layouts, or after a picture is dropped; a cookie design opened there still takes artwork and stamp text; the Cookie Cutter still has all its ways to start.
- Tests that went by the 3D Editor to make a cookie now go by the Cookie Cutter, or open the full page directly where they check its fields. No check was taken out.
- Passed: 3D Editor, accessibility, own shapes, text, properties, dark pages, menus, cookie steps, cookies, picture import, pick up and place, thin parts, drawing, shortcuts, tabs, and first set. Types and lint clean.

### A neutral dark theme with one green accent (2026-12-28)
- Contrast worked out for every text color of the dark theme on every panel color: at least 4.5:1; signs, lines and pieces in the 2D view at least 3:1, except pieces that are left out, which are meant to be faint. The thin edges of fields and buttons are quieter, 1.6:1, as they were before.
- Light theme: pictures of all five tabs, menus, settings and the phone view before and after are the same but for a few pixels on the edges of 3D parts, which also differ between two pictures of the same version.
- Passed: dark pages, accessibility, phone view, tabs, 3D Editor, piece colors, print check, filament choice, 3D views, settings, menus, designs, start pages, inventory, Print tab, workspaces, cutting tools and text on a model: 133 browser tests. The built app: 6 passed, 4 left out by their own conditions. Unit tests of the 3D views and the interface: 211 passed. Types and lint clean.
