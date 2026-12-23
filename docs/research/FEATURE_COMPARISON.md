# What other programs have that Charm Studio does not

Research for the owner, 2026-12-15. Two questions: which useful features do other programs have that Charm Studio lacks, and what should be added to the cookie cutter generator.

## 1. The short answer

### Where Charm Studio is already strong

- **The whole set in one go.** Pick a shape, a picture, a photo or a name and get a cutter, a matching stamp and a handle. Cookiecad, the best-known cutter website, asks $14.99 a month for the stamp part.
- **Careful picture work.** You can move, resize, cut, join and delete single pieces of a drawing after importing it, and give each piece its own height. Cookiecad users are still asking for different depths.
- **A sturdy blade shape by default.** Cookiecad users [asked again and again](https://community.cookiecad.com/t/20) for a blade that gets thicker towards the grip. Ours already does, though it has not been tested in print.
- **Yours, private, and free.** No account, no credits, no monthly price. The design stays on your computer, unless you ask an AI to help: a photo redraw goes to ChatGPT, and the assistant sees the design you share with it.
- **Real design tools behind it.** Exact shapes, rounding, hollowing and combining, in the same app.

### What is not special any more

A matching cutter and stamp is now common. Bambu Lab's own MakerLab page lists a "Cookie Cutter Studio", and several free websites do it too. What can still set Charm Studio apart is a handle that is **proven to fit**, and screens anyone can use.

### The most important gaps

1. **Nothing is proven in print yet.** No feature matters as much as the handle fit test and the first real cookie.
2. **The ready-made library is almost empty.** It has 2 finished designs and 12 plain shapes. Free websites have 38 to 46. Our own list describes 95 designs, so 93 are waiting to be drawn.
3. **One cookie at a time.** There is no way to type ten names and get ten stamps, or to make one design in three sizes.
4. **The app does not think about dough.** It does not ask how thick yours is or how much your recipe spreads in the oven.
5. **No cut-out inside a cookie,** such as a heart-shaped window or a ring.

### What to do, in order

| When | Do this |
|---|---|
| Now | Print the handle fit test. Fill the shape library, winter and Christmas first. Add the check that warns about parts too thin to cut. |
| After the first real cookie | Handle fit that adjusts to your printer. Friendly fonts and a list of names. Dough helper. Several sizes. |
| Later | Cut-out windows. Splitting and importing models. Short lessons. |

**Not now:** rolling pins, cake pops, clay earrings, selling tools, and building our own AI 3D generator. Reasons are in section 6.

## 2. How this was checked

- **Our app:** read from the code and the project documents on the combined redesign branch (pull request 87, commit `d4cfbac`), plus pull requests 85 and 86. Not checked by using the app.
- **Other products:** the makers' own pages first. **Every link was checked on 2026-12-15.** Some sites (Autodesk, Bambu's MakerWorld, Meshy, Tripo) refuse automatic link checkers but open in a browser. No account was made, nothing was bought or uploaded, and no other product was tried hands-on. A "yes" means the maker says so, not that it was tested.
- **Marks:** no mark means the page was opened. **(s)** means only a search summary was seen, which is weaker. **(3)** means someone other than the maker says it.
- **"Not seen"** means the pages we read do not mention it. It does not prove that the feature is missing.
- Anything labelled **Our view** is judgement, not a fact from a source.

Status of features in our app: **Have** · **Built** (in a pull request, not merged) · **Planned** (with its W number) · **Missing**.

Pull request 87 was itself not merged when this was written. The new start pages, simple save page, tabs and view cube exist only there, so count them as **Built**. The rows marked **Have** do not depend on it.

## 3. Comparison

### 3.1 Cookie cutter makers: who they are

| Tool | What it is | Price | Source |
|---|---|---|---|
| **Cookiecad** (V8) | The reference tool. Uploaded picture to cutter, imprint cutter, stamp, stencil, roller, cake topper | Free: cutter and one-piece imprint cutter. Premium $14.99 a month or $150 a year: stamps, text, sets, saved designs | [plans](https://app.cookiecad.com/premium), [types](https://app.cookiecad.com/docs/cutter-types) |
| **Cookie Cutter Studio** in Bambu's MakerLab | Made by a partner. Cutters and stamps from shapes, names and pictures | Listing opened; the tool needs a login, so it was not tried. Free basics and a one-time PRO purchase (s). Selling prints reportedly needs another licence (s). Prices not found | [listing](https://makerworld.com/en/makerlab), [article](https://3druck.com/en/programs/bambu-lab-cookie-cutter-studio-creates-cookie-cutters-and-dough-stamps-for-3d-printing-12167619/) (s) |
| **BakePress** | Broadest set for sellers: AI outlines, many sizes and designs at once, plates sized to the printer | Free cutters; $8.99 or $15.99 a month. Commercial use on every plan | [prices](https://www.bakepress.com/pricing), [news](https://www.bakepress.com/whats-new) |
| **RAW generator** | Free and private, very close to our ideas: dough thickness, bridges, inner windows, pusher plate | Free | [tool](https://raw.org/tool/cookie-cutter-generator/) |
| **chiptron.eu** | Free picture-to-cutter page with stamp, window cookies and 38 shapes | Free | [page](https://chiptron.eu/cookie-cutter-from-an-image-custom-cookie-cutters-for-3d-printing/) |
| **Cutter Canvas** | Cutter, stamp, fondant pieces, dough and icing calculator | Manual use free; AI uses credits | [site](https://cuttercanvas.com/) |
| **CutClay** | For clay earrings. Updated 13 December 2026, 2,900+ shapes | 3 free exports; $12 a month, $49 a year or $199 once | [prices](https://cutclay.com/pricing/), [changes](https://cutclay.com/changelog/) |
| **CookieCutter Lab** | Design app that also prints and ships | $7.89 to $29.89 a month | [site](https://cookiecutterlab.com/cookie-cad-alternative) |
| **Layerling** | Free general 3D editor with a one-click cookie cutter; also open source (AGPL) | Free | [features](https://layerling.com/guide/features.html), [changes](https://raw.githubusercontent.com/henmedia/layerling/main/docs/CHANGELOG.md) |
| **Cookie Cutter Maker** for Blender | Add-on: three sizes in one click, storage lid, 13 seasonal shapes | Paid; $9 (s) | [product](https://superhivemarket.com/products/cookie-cutter-maker) |

Other tools with one idea worth knowing:

- **Cake Topper Generator:** 40 fonts. ([page](https://caketoppergenerator.com/cookie-cutters))
- **MiniForge:** a list of names, on its paid level. ([directory](https://skipthecad.com/generators/miniforge-cookie-cutter-studio/) (3))
- **Obloid:** shows grams, and its file opens in Bambu Studio with settings. ([page](https://obloid.app/tools/cookie-cutter))
- **TerraPrinter:** shows a "baked cookie" view. ([page](https://terraprinter.com/tools/cookie-cutter-generator/))
- One independent directory lists 35 cutter and stamp generators, 16 of them free. ([list](https://skipthecad.com/category/cookie-cutters/) (3))

Names in the research request that turned out differently: cookiecutterstudio.com and bakerlogy.com answered as shops, cookiecaster.com is now an unrelated blog, and cookiecuttermaker.com and cookiecutterkingdom.com did not answer.

### 3.2 Cookie cutter features

Unless a cell has its own link, the sources are the links for that tool in 3.1. Cookiecad details also come from its [settings page](https://app.cookiecad.com/docs/designer-settings) and [release notes](https://app.cookiecad.com/whats-new).

| Feature | Charm Studio | Others |
|---|---|---|
| Cutter with a blade that gets thicker towards the grip | **Have**: 0.50 mm edge, 2 mm wall, 17 mm high | Cookiecad (some types paid), RAW, chiptron, BakePress "step blade" |
| Matching stamp with a set gap | **Have** | Cookiecad (paid), BakePress (paid), RAW, chiptron, Cutter Canvas |
| Handle that comes off | **Have**, not yet tested in print | Cookiecad (screw or glue), RAW (press fit), chiptron (hex pin), MakerLab with a fit setting (s) |
| Lines pressed in, or lines that stand up | **Have** both | Cookiecad, BakePress, Layerling |
| Different depth for each part of the picture | **Have** | Asked for by Cookiecad users ([topic](https://community.cookiecad.com/t/feature-requests-what-new-features-would-you-like-to-see-in-cookiecad/20?page=5)) |
| Picture clean-up, background removal, thin lines made wider | **Have** | RAW ("make it cookie-friendly"), CutClay, Cutter Canvas |
| Photo of a cookie to line drawing | **Have**, through ChatGPT and Codex on the computer | BakePress and [Cookie Spark](https://makecookiecutters.com/), in limited numbers |
| Name cookie from typed words, also curved | **Have**, with 2 built-in fonts plus your own | MakerLab (9 fonts (s)), Cake Topper Generator (40), chiptron |
| Ready-made designs with drawn details | **2 designs** and 12 plain shapes; 95 described | chiptron 38, [RAW](https://raw.org/tool/cookie-cutter-generator/) 41, 3D MakerBench 46 [(3)](https://skipthecad.com/generators/makerbench-cookie-cutter-generator/), CutClay 2,900+ |
| List of names to a full plate | **Missing** | MiniForge (paid (3)); not seen anywhere free |
| Several sizes at once | **Missing** | BakePress (paid), CutClay, Blender add-on |
| Cut-out window inside the cookie | **Missing**; the app says so | RAW, chiptron, CutClay, Layerling. Not in Cookiecad, where users merge two cutters by hand ([October 2026](https://community.cookiecad.com/t/how-to-get-a-center-cut/3296)) |
| Dough thickness as a question | **Missing**; the preview uses a fixed 6 mm | RAW |
| Size correction for spreading | **Missing** | None seen for cookies. CutClay has one for clay ([calculator](https://cutclay.com/clay-shrinkage-calculator/)) |
| Warning for dough parts too thin to survive | **Missing** for the cookie shape; **Have** for the drawn lines | RAW, Layerling (general print check) |
| Plate to push sticky dough out | **Missing** | RAW; Cookiecad for cake pops |
| Weight or cost | **Missing** in the app | RAW, Obloid |
| Preview of the finished cookie | **Have** | Cookiecad V8, TerraPrinter, BakePress |
| True-size paper print | **Missing** | Cookiecad (PDF), Cutter Canvas (projector) |
| Name or size on the cutter itself | **Missing** | Cookiecad (paid), BakePress |
| Cutter and lines in one piece | **Missing** | Cookiecad and BakePress, both free |
| Stencil or practice cookie | **Missing** | Cookiecad (paid), BakePress (paid) |
| Several cutters joined in a grid | **Missing** | Cookiecad (paid) |
| Plates arranged for the printer | **Have** | BakePress (paid), Blender add-on |
| File with print settings for Bambu Studio | **Have** for ordinary parts; cookie sets save shapes only until testing is done | Obloid |
| Works on a phone | **Have** (W-27); not yet tried on a real phone | Cookiecad, BakePress, RAW |

### 3.3 What bakers and sellers say

- **Cutters crack where the blade meets the grip.** It is a steady topic with Cookiecad users ([one thread](https://community.cookiecad.com/t/486)). Causes they name: silk filament, printing too cool, and a blade width that does not match the printed line width.
- **Screw-in handles that do not screw in** are still reported in November 2026 ([thread](https://community.cookiecad.com/t/cookie-stamp-holder-not-screwing-in-the-stamp-part/3335)).
- **Most cutters are 51 to 89 mm on the longest side.** BakePress counted 3,221 of its own exports between May and November 2026: 58 % were in that range, and the middle one was 89 mm ([data](https://www.bakepress.com/blog/cookie-cutter-sizes)). Our starting size is a 65 mm stamp.
- **Dough spreads very differently by recipe.** One baker used the same 70 mm cutter on three doughs. One kept its size; two grew by about 13 mm ([photos](https://www.simplysogood.com/sugar-cookie-guide/)). That is one kitchen, not a study.
- **Usual dough thickness is about 6 mm** for cut-out cookies ([guide](https://www.bakepress.com/blog/cookie-cutter-sizes)).
- **The step to the slicer stops people.** Reviewers of one iPhone app bought it and then could not open the file ([reviews](https://apps.apple.com/us/app/id6759241209)).
- **Selling:** Etsy changed its rules in June 2025. Two trade papers read them as requiring the seller's own original design ([TCT](https://www.tctmagazine.com/from-templates-to-originality-etsy-new-3d-printing-policy/), [3DPrint.com](https://3dprint.com/318874/etsy-reduces-selection-of-3d-printed-goods/)). Etsy's own text could not be opened.

### 3.4 Food contact: what is known

| Claim | Source | How strong |
|---|---|---|
| Bacteria collect between printed layers | [Peer-reviewed study, 2021](https://pmc.ncbi.nlm.nih.gov/articles/PMC8192718) | Good for the effect. It did not test cutters, food or washing |
| Printed cutters are possible, but treat them as something to throw away after some use; brass nozzles wear into the print | [Prusa](https://help.prusa3d.com/article/food-safe-fdm-printing_112313) | Maker's advice |
| Every ingredient of Bambu PLA Pure is certified to the EU food plastics rule. Bambu takes no responsibility for the printed object, says prints do not suit liquid food, and limits it to 60 °C | [Bambu Lab, June 2026](https://blog.bambulab.com/introducing-bambu-lab-pla-pure-a-filament-made-for-printing-where-you-live/) | Good for the filament, says little about a print |
| Bambu also advises against fatty food with PLA Pure | [Notebookcheck](https://www.notebookcheck.net/Pure-PLA-Why-food-safe-3D-printing-is-much-more-complex-than-it-sounds.1294911.0.html) (3) | Not confirmed with Bambu. It matters, because cookie dough is fatty |
| Hand washing and a dishwasher were equal on day one; hand washing was slightly worse by day ten | [Small PETG cup study, 2025](https://real.mtak.hu/247468/1/446-article-p135.pdf) | Small; not PLA |

We found **no study of printed cookie cutters** and none that measured lead in PLA printed through a brass nozzle.

**Our view:** contact is short and the dough is baked, so the risk looks low, but nobody has shown it. The app should never say "food safe".

### 3.5 Simple 3D programs and CAD

| Program | State and price | Worth noticing | Source |
|---|---|---|---|
| **Tinkercad** | Runs in the browser and on iPad | One-action lessons. In 2026: a tracing picture, and a ruler where typing a new distance moves the part. No fillets | [lessons](https://www.tinkercad.com/learn), [picture](https://www.tinkercad.com/blog/reference-image), [ruler](https://www.tinkercad.com/blog/measure), [fillet complaint](https://hackaday.com/2025/11/18/a-quick-primer-on-tinkercads-new-features) |
| **Layerling** | Free; started September 2026 | Split with joints, threads, hinges, print check, text around a cylinder, 27 languages. No editable step history | [features](https://layerling.com/guide/features.html), [limits](https://github.com/henmedia/layerling) |
| **SelfCAD** | Free plan; Pro $14.99 a month | Interactive lessons, built-in slicer | [prices](https://www.selfcad.com/pricing) |
| **Womp** | Free; Pro $9.99 a month, billed yearly | Soft shapes, live work with others, AI | [prices](https://www.womp.com/pricing) |
| **Microsoft 3D Builder** | Ended: no support and gone from the Store since July 2024 | Leaves Windows users without a simple "open, repair, print" tool (our view) | [Microsoft](https://learn.microsoft.com/en-us/windows/whats-new/deprecated-features) |
| **Fusion** | Free for personal, non-commercial use; $680 a year. Plans change on 28 January 2027 | Step history, text on curved faces, official Claude connection | [free plan](https://www.autodesk.com/products/fusion-360/personal), [new plans](https://www.autodesk.com/products/fusion-360/blog/introducing-new-autodesk-fusion-plans-what-you-need-to-know/), [Claude](https://www.autodesk.com/campaigns/fusion-360/claude-fusion) |
| **Onshape** | Free designs are public and non-commercial; from $1,500 a year | Versions, working together, phone app | [prices](https://www.onshape.com/en/pricing) |
| **FreeCAD** | Free; 26.3 released 3 December 2026 | Copies along a path, removing a hole or rounding from a finished part | [news](https://www.freecad.org/news/freecad-26-3-is-out/), [notes](https://reqrefusion.github.io/FreeCAD-Documentation-html/wiki//Release_notes_26.3.html) (copy) |
| **Shapr3D** | Free with 2 projects; paid from $17 a month | Pull a face to change it, overhang check, copies along a path | [prices](https://www.shapr3d.com/pricing), [December 2026](https://discourse.shapr3d.com/t/26-230-introducing-the-pipe-tool-new-sketch-tools-and-surface-analysis/42981) |
| **Plasticity** | $175 or $299 once | Reusable parts library | [site](https://www.plasticity.xyz/) |
| **SOLIDWORKS for Makers** | $48 a year, half price now | Wall thickness and overhang check. Sales allowed up to $2,000 a year | [offer](https://www.solidworks.com/solution/solidworks-makers), [rules](https://www.3ds.com/store/faq/makers.md) |
| **OpenSCAD** | Free; stable version is still 2021.01, a new one is being tested | Sliders that change a ready model | [news](https://www.openscad.org/news.html) |

### 3.6 AI and picture-to-3D

| Tool | State and price | Worth noticing | Source |
|---|---|---|---|
| **Meshy** 7.5 | 100 free credits a month; from $20 | Photo to a soft relief with size and depth in mm (paid), checks thin walls for printing, official AI connection (MCP) | [relief](https://docs.meshy.ai/en/api/relief), [print check](https://docs.meshy.ai/api/v2/analyze-printability.md), [prices](https://www.meshy.ai/pricing) |
| **Tripo** | Free use is non-commercial; from $20 | Splits a model into parts | [prices](https://www.tripo3d.ai/pricing) |
| **Rodin** (Hyper3D) | $1.50 a credit, or from $24 a month | Official AI connection (MCP) | [prices](https://hyper3d.ai/subscribe), [MCP](https://hyper3d.ai/features/mcp) |
| **Bambu MakerLab** | Many free makers; AI ones use credits. New "Aimia" AI studio in beta | Free photo-to-relief, sign, keychain and coaster makers | [MakerLab](https://makerworld.com/en/makerlab), [relief](https://skipthecad.com/generators/makerlab-relief-sculpture-maker/) (3) |
| **Hunyuan3D** 2.1 | Can run at home with a 10 to 29 GB graphics card | Licence does not cover the EU, UK or South Korea | [licence](https://raw.githubusercontent.com/Tencent-Hunyuan/Hunyuan3D-2.1/main/LICENSE) |
| **TRELLIS.2** | Free, MIT licence | Officially needs Linux and a 24 GB graphics card | [project](https://raw.githubusercontent.com/microsoft/TRELLIS.2/main/README.md) |

We found no independent test of any of these on flat stamps. **Our view:** whole-object AI is the wrong tool for line stamps. It invents a back and sides and gives no exact line width. A clean line drawing raised to an exact height, which is what we do, suits dough better.

### 3.7 Slicers: what not to copy

| Feature | Bambu Studio [2.9.2](https://github.com/bambulab/BambuStudio/releases) | Charm Studio |
|---|---|---|
| Text on a surface, SVG raised or cut in | [Yes](https://wiki.bambulab.com/en/software/bambu-studio/3d-text) | **Have** on stamps; **Missing** on curved faces |
| Cut with plug, dowel, snap or dovetail | [Yes](https://wiki.bambulab.com/en/software/bambu-studio/cut-tool) | **Planned** (W-25) |
| Supports, seams, ironing, calibration | Yes ([settings in its code](https://github.com/bambulab/BambuStudio/blob/master/src/libslic3r/PrintConfig.cpp)) | Leave to the slicer. W-24 only passes the choice on |
| Print time and cost | [Yes](https://forum.bambulab.com/t/slicer-shows-cost/3375) (s) | Show weight in the app; leave time to the slicer |

- OrcaSlicer 2.5 has its own [drawing-based CAD tab](https://www.orcaslicer.com/wiki/design/design_tab), still experimental and switched off by default.
- Bambu Studio keeps print settings only from files marked as its own. For others it loads shapes and colours ([its code](https://github.com/bambulab/BambuStudio/blob/master/src/libslic3r/Format/bbs_3mf.cpp), read, not run). Our full project files already carry that mark (`packages/bambu3mf/src/writer.ts`).

## 4. Cookie cutter generator: recommendations, ranked

Value is for this owner: children's designs, home baking, no technical background. Effort: **small** is one focused session, **medium** several steps, **large** new geometry plus testing.

| # | Recommendation | Value | Effort | When |
|---|---|---|---|---|
| 1 | Fill the ready-made library | High | Medium | Now |
| 2 | "Will it cut?" check | High | Small | Now |
| 3 | Test piece and adjustable handle fit | High | Medium | Right after the fit test |
| 4 | Friendly fonts and a list of names | High | Medium | After the first real set |
| 5 | Dough helper: thickness and spreading | High | Small to medium | After the first bake |
| 6 | One design in several sizes | Medium | Medium | After 4 |
| 7 | Cut-out windows | Medium | Large | After 5 |
| 8 | Weight and cost | Medium | Small | Any time |
| 9 | Care card and honest food advice | Medium | Small | With the first real set |
| 10 | Print at true size on paper, and save a picture | Medium | Small | Any time |
| 11 | Plain pusher plate | Medium | Small | Only if dough sticks |
| 12 | Pictures for "lines go in" and "lines stand up" | Medium | Small | Any time |
| 13 | Name or size on the part | Low | Medium | After 6 |
| 14 | Paint-your-own set: stencil and practice cookie | Medium | Medium | Later |
| 15 | Cutter and lines in one piece | Low | Medium | Later |

### 1. Fill the ready-made library

- **You would see:** a wall of cute cookies sorted by occasion, with this season first.
- **Who has it:** chiptron (opens on the season), RAW, CutClay, BakePress.
- **Why:** it is the fastest way from opening the app to a finished set, and today there are only two choices with drawn details.
- **Effort:** medium. No new geometry. `tools/library/generate.mjs` draws and `build.mjs` traces; `catalog.json` already describes 95 designs. The work is drawing time within the Codex limits, and looking at every result.
- **Risks:** uneven style, lines that are too thin. The list still holds a skull, a spider web and a witch hat, which go against the owner's "cute, never spooky" rule. Remove them or redraw them as friendly versions first.
- **First batch:** Christmas tree, snowman, mitten, candy cane, reindeer, stocking, ornament, onesie, baby bottle, pram, birthday cake.

### 2. "Will it cut?" check

- **You would see:** a red ring around a thin ear or tail, with "This part is too thin. The dough may tear here", and a button that makes it thicker.
- **Who has it:** [RAW](https://raw.org/tool/cookie-cutter-generator/) warns about dough necks under 3 mm. [3D AI Studio](https://www.3daistudio.com/blog/how-to-make-a-custom-cookie-cutter) names about 3 mm as the smallest feature.
- **Why:** it stops a wasted print before it starts.
- **Effort:** small. `packages/contours/src/analysis.ts` already finds thin parts and narrow gaps in the artwork. The new step is to run it on the cookie outline with its own limit, and to add the wording to `plainIssues.ts`.
- **Risks:** 3 mm is a habit, not a measured limit. Show it as advice only and correct it after the first bakes.

### 3. Test piece and adjustable handle fit

- **You would see:** "Print this small piece first (about 20 minutes). Which one turns and holds?" You click the one that fits, and every later set uses it.
- **Who has it:** MakerLab reportedly has a fit setting (s). Cookiecad has a gap setting but still gets reports of handles that do not fit.
- **Why:** this is where other tools fail and where we can be better.
- **Effort:** medium. The three-receiver test exists (`tools/bambu/fit-test-a1.ts`; sliced at 19 minutes in total, 4.77 g, not printed). Needed: a page, and one stored choice per printer and filament.
- **Risks:** the gap is part of the manufacturing standard, so this needs a standard revision with its tests. Wait for the result of the test already planned as C3.

### 4. Friendly fonts and a list of names

- **You would see:** a box where you type or paste "Mia, Leo, Anna…", one look for all of them, and a button "Make 10 cookies". The stamps are placed on as many plates as needed.
- **Who has it:** MiniForge, paid (3). Nobody free that we found.
- **Why:** birthdays, school parties and place cards. Our removable handle gives a real advantage: **ten stamps can share one handle.** If all names use the same cookie shape, they also share one cutter.
- **Effort:** medium.
  - Fonts: only Bút Lụa and DejaVu Sans are built in. Add six to ten rounded, child-friendly fonts. Use the SIL Open Font License, and record each as in `FONT_LICENSES.md`.
  - Names: `TextEditor`, `addCookieSet` and `arrangeAll` exist. Missing are a list, one undo step for the whole batch, and a progress line. A text stamp was measured at 1.2 to 2.4 seconds, so ten names should take well under a minute.
- **Risks:** long names make wide stamps, so offer "same letter size" or "same cookie size". Vietnamese letters must be checked in every font.

### 5. Dough helper

- **You would see:** "How thick do you roll your dough?" with three pictures, and "Did your last cookie grow?" where you type the size of the cutter and the size of the baked cookie. Next time you can ask for the size *after* baking.
- **Who has it:** RAW asks for dough thickness. Nobody we found corrects for spreading in cookies.
- **Why:** it is the difference between a nice model and a nice cookie. One baker's results ran from no change to about 13 mm.
- **Effort:** small to medium. The app can already size a cutter by its inside (`solveSize`, "Cutter inside (before baking)"). The correction changes that number. The cutter height stays at the standard 17 mm, and the app only warns if the dough is too thick for it.
- **Risks:** spreading happens at the edges, so thin parts change more than wide ones, and one test cookie cannot describe that. Call it "about", keep it off by default, and store it per recipe.

### 6. One design in several sizes

- **You would see:** tick "small, medium, large" and get three sets.
- **Who has it:** BakePress (paid, up to 25), CutClay, the Blender add-on.
- **Why:** gifts and cookie boxes. Enlarging a finished model in the slicer spoils the blade and the handle fit; building each size new does not.
- **Effort:** medium. Each size can be built with the existing commands, sharing the batch work from number 4.
- **Fix first:** copying a whole set is wrong today. `commands.duplicate` copies the stamp, but the copied cutter and handle stay tied to the **original** stamp, so editing the copy does not change its cutter. Confirmed by running the command on 2026-12-15.
- **Risks:** fine lines get too thin in the small size. Run the checks for each size.

### 7. Cut-out windows

- **You would see:** click a shape inside the cookie and choose "Press in" or "Cut out".
- **Who has it:** RAW, chiptron, CutClay and Layerling. Cookiecad users still merge two cutters by hand.
- **Why:** jam cookies with a heart window, rings and letters with holes.
- **Effort:** large. `packages/contours/src/cutter.ts` follows the outside only, on purpose. It needs inner blades, bridges that hold them above the dough, and a stamp that leaves room for them.
- **Reuse:** Layerling plans such bridges and is AGPL like us. RAW's approach is a good pattern, but no reuse licence was found, so take the idea and not the code.
- **Risks:** this changes the manufacturing standard and needs print tests. The small piece can stick inside the window.

### 8. Weight and cost

- **You would see:** for example "About 24 g of filament, around $0.50".
- **Who has it:** RAW and Obloid show grams.
- **Effort:** small. The app knows the exact volume of every part and the density of each filament, and our standard prints everything solid, so the estimate should be close. The price per kilo is the owner's own number. Compare it once with Bambu Studio.
- **Risks:** do not guess the print time. It depends on the slicer.

### 9. Care card and honest food advice

- **You would see:** a short card when you save: wash by hand in lukewarm water right after use, dry well, no dishwasher, replace it when worn or cracked.
- **Who has it:** shops and filament makers give this advice; we saw no cutter tool that builds it in.
- **Effort:** small, text only. The words come from section 3.4.
- **Also:** the filament library in pull request 86 already lists Bambu PLA Pure. Using it for stamps would be a change to the manufacturing standard. **The owner should decide**, after a test of strength and detail.
- **Risks:** never write "food safe" or "certified" about a print.

### 10. True size on paper, and a picture to share

- **You would see:** "Print on paper at real size" and "Save a picture of the cookie".
- **Who has it:** Cookiecad (PDF template), Cutter Canvas (projector).
- **Why:** many people misjudge the size of slim designs. Paper costs nothing.
- **Effort:** small. The outline is known exactly, and saving a picture already works in the photorealistic view. Add a line of 50 mm to check that the printer did not resize the page.

### 11. Plain pusher plate

- **You would see:** "Dough sticks? Add a pusher."
- **Who has it:** RAW.
- **Our view:** the stamp already fits inside the cutter with a small gap, so it may push the cookie out by itself. Try that with the first real set. Only if it fails, add a plain plate with the same handle seat.
- **Effort:** small, because it is a stamp without a picture.

### 12. Pictures for the two stamp types

- **You would see:** two cookie pictures, "the lines go in" and "the lines stand up".
- **Why:** sellers use the words emboss and deboss in opposite ways. One maker says its [raised-line stamps](https://justlittleluxuries.com.au/pages/about-our-products) are for fondant and not for cookie dough. The app should say so too.
- **Effort:** small. Both types exist; only the choice on screen changes.

### 13. Name or size on the part

Users of Cookiecad have asked for it for years, and BakePress now prints the size on the grip. For us it helps once there are several sizes. Medium effort: it needs a safe place on the stamp back or the grip and a rule in the standard.

### 14. Paint-your-own set

Children get an iced cookie with a line drawing and paint it. [The Cookie Countess](https://www.thecookiecountess.com/blogs/recipes-and-tutorials/making-and-decorating-pyo-paint-your-own-cookies) explains the method and says simple drawings with large areas work best, which is our style. One drawing could make the cutter, a stencil and a printed practice cookie. A stencil needs bridges, so do it after number 7.

### 15. Cutter and lines in one piece

Free in Cookiecad and BakePress. It needs no handle and prints faster, but the lines press to one fixed depth, whatever the dough thickness. Our two-part set is better for fine pictures. Build this only if the handle turns out to be a problem.

## 5. General 3D gaps, ranked

Sources for the other programs are in 3.5 to 3.7.

| # | Gap | Status | Who has it | Value | Effort and reason |
|---|---|---|---|---|---|
| 1 | Open a ready-made STL or 3MF, and check and repair it | **Planned** W-26 | Layerling, Bambu Studio, FreeCAD | High | Large: we have no mesh import. Add "check and repair" to the plan, since 3D Builder is gone |
| 2 | Split a part and join it again | **Planned** W-25 | Layerling, Bambu Studio | High | Large; joint planning can come from Layerling |
| 3 | Short lessons, one action each | **Missing** | Tinkercad, SelfCAD | High | Medium: needs a small guide layer. The start pages help with cookies only |
| 4 | "My designs" with pictures | **Missing**: designs are files; the browser keeps automatic copies for recovery | Cookiecad (paid), Tinkercad | High | Medium: storage exists, but holds one working copy per tab |
| 5 | Type a distance and the part moves; a copy that repeats the last step | **Missing** (measuring and simple rows and circles **Have**) | Tinkercad | Medium | Small to medium: exact measuring exists |
| 6 | One print check for any part: thin walls, overhangs, loose pieces | Partly **Planned** W-24 | Layerling, Shapr3D, SOLIDWORKS | Medium | Medium |
| 7 | Text and pictures around a cup or ball | **Missing** (flat and slanted faces **Built**, W-17) | Layerling, Fusion, Bambu Studio | Medium | Large: needs exact wrapping |
| 8 | Useful ready parts: box with lid, hinge, screw thread | **Missing** | Layerling, Fusion | Medium | Medium each; a common way to add them was designed but put aside |
| 9 | Round one chosen edge | **Missing**: edges are chosen by rule | Most CAD | Medium | Large: edges must keep their identity after changes |
| 10 | Named sizes that drive a design, with sliders | **Missing** | OpenSCAD, Onshape, Fusion (paid) | Low for this owner | Large |

Already there or built, so not gaps: combining shapes, rounding, hollowing, sketches with rules, loft and sweep, editable steps, STEP files, placing on any surface (W-17), filament library (W-22), view cube (W-21).

## 6. What not to build, and why

| Idea | Why not |
|---|---|
| Our own AI 3D generator | Good ones need a 10 to 32 GB graphics card, change monthly, and suit figures, not line stamps. Import their files through W-26 instead |
| Rolling pins, cake pops, cake toppers | Popular elsewhere, but each is a new product with its own tests. Finish the cutter first |
| Clay earring tools | A different hobby with different sizes; CutClay already does it well |
| Shop features: invoices, mock-up adverts, licences | The app is for personal use (owner, 2026-12-14) |
| Accounts, cloud storage, working together live | Against the private, on-your-computer idea, and costly |
| Supports, seams, speeds, calibration | Bambu Studio does this well; passing the choice on is enough |
| Printing straight from the app | Needs Bambu Connect or a special printer mode ([Bambu](https://wiki.bambulab.com/en/software/third-party-integration)). Saving a correct file is simpler |
| Soft photo reliefs, for now | Meshy and MakerLab do it. Cookie dough holds lines better than soft shading (our view, not tested) |
| A whole sheet of joined cutters | A printed one is limited to the printer's plate, and our per-cutter handle would not fit the idea |
| A phone shop app | The web page planned as W-27 is enough; the cutter apps we found have few ratings |

## 7. Open source that could help

All of these may be combined with our AGPL-3.0-only licence if their notices are kept. This is general licence knowledge, not legal advice. Checked on GitHub on 2026-12-15. **Our view:** nearly all are weeks or months old with few users, so take ideas and small pieces, not whole parts.

| Project | Licence | Useful for |
|---|---|---|
| [henmedia/layerling](https://github.com/henmedia/layerling) | AGPL-3.0 | Bridges for windows (7), split planning (W-25), print check |
| [nyrosmith/shapesmith](https://github.com/nyrosmith/shapesmith) | MIT | A printable dough test stamp with lines and gaps, cost display |
| [christianfaur/cookie-cutter-studio](https://github.com/christianfaur/cookie-cutter-studio) | GPL-3.0 | Colour decides what is cut and what is pressed |
| [razorglyon/cookie-cutter-designer](https://github.com/razorglyon/cookie-cutter-designer) | MIT | Batch on a plate, hand-placed bridges |
| [oyabecraft/cookie-cutter-designer](https://github.com/oyabecraft/cookie-cutter-designer) | MIT | Warnings for narrow necks and sharp corners |

**Do not copy** from projects without a licence, such as `Papooch/cookie-cutter-generator` and `SchreiverJ/cookie-cutter-mcp`, or from `gracege17/stamp-printer` (non-commercial licence).

## 8. Suggested roadmap rows

For the lead to copy into `docs/management/WORKSPACE_REDESIGN.md`. The numbers are free as of this branch.

| ID | Priority | Work | State |
|---|---|---|---|
| W-28 | P0 | **Ready-made library**: draw, check and ship the 93 described designs still missing, season first; remove or soften the spooky ones | Proposed. 2 of 95 shipped. No geometry change |
| W-29 | P0 | **"Will it cut?" check**: thin parts of the cookie outline marked in plain words, with a fix button; advice only, no new standard value | Proposed. Uses `contours/analysis.ts` |
| W-30 | P0 | **A copied set is a set**: a duplicated cutter and handle follow the duplicated stamp, with a test | Proposed. Bug in `commands.duplicate`; needed for W-33 |
| W-31 | P1 | **Test piece and fit choice**: print the receivers, pick the one that fits, stored per printer and filament | Proposed, after C3. Needs a standard revision |
| W-32 | P1 | **Names**: six to ten friendly open fonts; a list of names to stamps that share one handle, spread over plates, one undo step | Proposed, after C4 |
| W-33 | P1 | **Sizes**: one design as small, medium and large, each built new and checked | Proposed, after W-30 and W-32 |
| W-34 | P1 | **Dough helper**: thickness with pictures; "size after baking" from one measured test cookie, per recipe; off by default | Proposed, after C4. Cutter height stays at the standard |
| W-35 | P1 | **Save page extras**: weight and cost, care card, true-size paper print, cookie picture | Proposed. No geometry change |
| W-36 | P2 | **Cut-out windows**: "press in" or "cut out" for inner shapes, with bridges | Proposed, after W-34. Needs a standard revision and print tests |
| W-37 | P2 | **Dough extras**: pusher plate if the first bake shows sticking; stencil and practice cookie after W-36 | Proposed |
| W-38 | P2 | **Short lessons and "My designs"**: one-action lessons; saved designs shown as pictures | Proposed |
| W-39 | P2 | **Quick moves**: type a distance to move a part; a copy that repeats the last step | Proposed |

Changes to existing rows:

- **W-26:** add "check and repair" for imported models.
- **W-16b:** show the two stamp types as pictures, with the fondant note.
- **C4:** also write down dough thickness, recipe, cutter size and baked size, whether the stamp pushes the cookie out, and the smallest line that stays visible. W-29, W-34 and W-37 need these numbers.

**Decisions for the owner:** whether stamps should move to Bambu PLA Pure, and later whether the starting size should grow from 65 mm. Neither should change before the first real cookie.

## 9. What could not be verified

- **MakerLab's Cookie Cutter Studio:** it needs a login. Its features beyond the listing come from search summaries of one article. Prices, sizes and real fit are unknown.
- **Reddit:** could not be read. **Etsy, MakerWorld model pages, Printables and Thingiverse** blocked reading. User opinions come mainly from Cookiecad's own forum and app reviews, which is not a balanced sample.
- **Quality of any product's result:** nothing was exported or printed.
- **Cutting and dough values** (edge width, 3 mm necks, 6 mm dough): habits and advice, not tests. No controlled spreading data was found.
- **Food contact:** no study of printed cutters; Bambu's advice on ordinary PLA and fatty food was not confirmed on its own site.
- **Phones:** no figures on how many people design cutters on one.
- **Prices:** as shown on the day, some with holiday offers. Shapr3D's own price and a price tracker disagree. Whether Fusion's free plan includes the Claude connection is not stated.
- **Our own app:** time and memory for a batch of names were not measured; the ten-name estimate multiplies earlier single measurements.
