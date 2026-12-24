## Changelog

### 2026-12-23 - Phone: how long it prints, every layer, and a filament for each part (W-27, W-65)

- **The step Save shows what the Print page of the computer shows.** "Show the layers" lets Bambu Studio on the owner's computer work out the print. Then the phone shows the time and the filament, "Look at these" with Show me, and every layer.
- **One large slider under the picture goes through the layers**, with a button for one layer less and one more. A finger drawn over the picture does the same; two fingers turn and zoom.
- **Lists open from below** and leave the picture in sight: time and filament, what to look at, filament, printer and order, other files. They close with the cross or by pulling them down.
- **The filament of the stamp, the cutter and the handle is chosen on the phone**, for one part or for all, from "My filaments" or from all brands. The parts take the colour at once.
- The file that is saved is the very one whose layers were looked at. After any change the layers go, and can be asked for again.
- Without Bambu Studio (another computer, or not signed in) the step works as before, with one short line that says where the layers can be seen.
- **A cookie from a picture or a name of one's own is always kept** under My designs when the next one is begun. There is no question to answer. A ready-made shape that was only looked at still makes room for the next one.
- **Tidied on every screen:** one-word buttons for the four ways to begin, all nine shapes in sight on a small phone, the name shown on its cookie while it is typed, smaller cards for the style, the size slider in sight together with its three pictures (on a very low screen the slider alone), and no second switch for the hole of the handle. Explanations moved behind "?".
- Letters twice as large: chips and tabs go onto a second line instead of out of the page, and the icons of the menu and the "?" grow with the letters.
- Back on the page of the finished file leads to the choices for it, not out of the step.
- **Phone page, very large letters:** no step is broken inside a word, also with wider letters.
- **All pages:** where only one card is open at a time, the other closes in the same moment. Before, both were open for an instant.

## Test results

### 2026-12-23 - Phone: how long it prints, every layer, and a filament for each part (W-27, W-65)

- A real set (stamp and cutter from the goat picture at 65 mm, fine detail) sliced by Bambu Studio: 269 layers, 794,485 lines, a file of 25 MB. Built app in Chrome as an emulated phone, 390 x 844 at three times the pixels.
- **Memory** of the page and the graphics process together: 680 MB in the step Save with the parts only, at most 756 MB while the layers were read, 691 MB with the layers shown, 590 MB after leaving the step. So the layers need about 80 MB at most; the aim was 300 MB. The rest is the page itself with its geometry engine; an empty page takes 157 MB.
- **Slider**, drawn from one end to the other and back by touch: half of the frames within 16.7 ms; with a brake of 4 times on the processor 95 of 100 within 21.3 ms and the longest 50 ms. The brake slows the page, not the drawing by the graphics process.
- `e2e/phone-print.spec.ts`, 8 tests with a stand-in for the server: both themes, touches sent as real touch events, the saved file compared byte by byte with the sliced one, stopping, a failure, no slicer, letters twice as large and in a wide font at four sizes, and axe.
- Looked at in pictures at 360 x 640, 390 x 844 and 430 x 932, with words made a third longer, and with letters twice as large.
- The browser tests of the phone and of the Print page: 50, of which 47 passed at once. Three were put right (a finger moved faster than a hand can, and one switch too wide with letters twice as large) and passed when run again.
- Not tested: a real iPhone, and the whole way through the owner's server. The stand-in answers at once; the file was made and read in 21 s on a busy computer, and the slicer itself took 25 s for this set, measured apart.
