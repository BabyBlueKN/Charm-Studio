## Changelog

### The 3D Editor is for 3D models only
- The Add panel of the 3D Editor opens on the basic 3D shapes. The cookie library and stamp artwork are there only when the open design has a stamp, below the 3D shapes.
- "Cookie cutter" is gone from its Create menu and "Make a cookie cutter" from its start card. The Cookie Cutter tab makes cookies, with all its tools as before.
- Text in the 3D Editor makes 3D letters straight away, with their height at the top. In a design with a stamp it still offers text for the stamp.
- A drawing in the 3D Editor offers "Make a cookie cutter", and Layouts the cookie cutter steps and "Artwork editing", only in a design with a stamp. Who has switched the steps on keeps them, with the cookie tools they lead to.
- A cookie design opened in the 3D Editor can still be changed in full.

## Test results

### The 3D Editor is for 3D models only (2026-12-28)
- New browser tests: the empty 3D Editor shows no word and no tool about cookies on its start card, in Create, Add, Text, Sketch and Layouts, or after a picture is dropped; a cookie design opened there still takes artwork and stamp text; the Cookie Cutter still has all its ways to start.
- Tests that went by the 3D Editor to make a cookie now go by the Cookie Cutter, or open the full page directly where they check its fields. No check was taken out.
- Passed: 3D Editor, accessibility, own shapes, text, properties, dark pages, menus, cookie steps, cookies, picture import, pick up and place, thin parts, drawing, shortcuts, tabs, and first set. Types and lint clean.
