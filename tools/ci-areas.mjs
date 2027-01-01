/**
 * Which browser tests belong to which part of the program, for the SHORT run of a draft (tools/ci-plan.mjs; the full run takes them all).
 * `files`: what a changed file's path must match. A file that matches nothing belongs where the files that use it belong, so only a place where
 * that is not telling needs a row. `specs`: names in apps/web/e2e without ".spec.ts", the most telling first: when time runs out, the last go.
 * ci-plan.test.ts checks that every name in the table is a browser test, that every row still has files, and that every source of the app leads
 * to a row. A new browser test: add its name to the rows it looks at. Until then it belongs to every change of the app, after the others.
 */
const SPLIT = ['cut-tools', 'group-parts', 'look-inside', 'split-walk', 'shape-parts', 'clean-split', 'quick-preview', 'join-sliders', 'every-colour', 'many-colours', 'model-split'];
const COOKIE = ['cookie', 'cookie-way', 'cookie-walk', 'simple-start', 'flow', 'cookie-tiles', 'first-set'];

export const AREAS = {
  checks: { files: [/^\.github\//, /^tools\/ci-/, /^apps\/web\/playwright/], specs: ['copy-set', 'view-cube', 'shared-folder'] },
  start: { files: [/src\/(App|main)\.tsx$/, /apps\/web\/(index\.html|vite\.config\.ts)$/, /\/public\/(manifest|icons)/, /src\/(styles|workspace)\.css$/, /ui\/(AppTabs|TileRail|NextStep|FlowBar|DocTabs|PrintPlace|tiles|openFiles|EditorBar|Welcome|Workspace|welcome|StudioTabs|StartParts|SplitStart|theme|visual|studio)/, /state\/(startUp|tabs|joined|workspace|uiMode|pages|ribbon)/],
    specs: ['tabs', 'by-words', 'print-tile', 'cookie-tiles', 'one-editor', 'one-bar', 'narrow-bar', 'app', 'simple-welcome', 'workspaces', 'visual', 'a11y', 'keyboard', 'small-windows', 'screen-leftovers', 'panel-heights'] },
  cookie: { files: [/ui\/(Cookie|cookie|SetCard|SetParts|setParts|StampType|stampActions|useStamp|FlowBar|FromPictures|SeveralNames|MoreSizes|PieceSliders|PartHead|Simple[EI]|simpleParts|properties|finish|WayOut)/, /ai\/makeCookie/, /state\/(cookie|wayOut|flow|setSizes|setScale|carryPlan|buildAhead|warmUp)/, /packages\/kernel\/src\/.*(cutter|stamp|cookie)/i],
    specs: [...COOKIE, 'way-out', 'separate-cookies', 'copy-set', 'simple-properties', 'simple-finish', 'sizes', 'names', 'jumpsuit', 'will-it-cut', 'cookie-edit.perf', 'create.perf', 'thin-blade', 'head-start'] },
  picture: { files: [/^packages\/contours\//, /src\/contours\//, /ui\/(Artwork|artwork|ImportArtwork|EarlyOutline|importEdits|PieceRows|DesignPieces|DetailPanel|picturePaths|besidePicture|PictureLooks|pieceLook|pieceView|lineControls|LineGhost|ArrangePieces|GroupButtons|plainIssues|ImportedSize)/, /state\/(art|line|thinLines|ungroup|pictureLines|marks)/, /^fixtures\/artwork/],
    specs: ['artwork', 'import', 'picture-tools', 'ungroup', 'piece-view', 'printability', 'sticker-border', 'viewport-edit', 'artwork.perf', 'menu', 'fingers'] },
  handles: { files: [/ui\/(Handle|handle|Lock|lockPlate|Placement|FitTest)/, /[hH]andle|[dD]uoLock|[lL]ock[A-Z.]/], specs: ['handles', 'locks', 'cookie-handles', 'fit-test'] },
  text: { files: [/^packages\/typography\//, /src\/text\//, /ui\/(Text|ModelText|textOnModel)/, /state\/(textEdit|modelText|face)/, /\/public\/fonts\//], specs: ['text', 'text-on-model', 'names'] },
  mechanical: { files: [/src\/mechanical\//, /(defaults|document)\/src\/(mechanical|mechParts|bolts|thread|gears|fittings|meshHoles|solidZones|solidFace)/, /bambu3mf\/src\/solidRound/, /split\/solid/, /io\/src\/solidPlaces/, /mesh\/src\/hole/, /occt\/(hardware|mechParts|gears|bench|fittings)/, /render\/src\/holeGhost/], specs: ['mechanical', 'text-on-model'] },
  shapes: { files: [/\/public\/library\//, /src\/library\//, /ui\/(Library|MyShapes|OpenShapes|Cookie(Library|Hover))/, /state\/(shape|cookieLibrary|readShapes|sameShape)/, /^tools\/library\//], specs: ['shapes', 'my-shapes', 'simple-start', 'open-shapes', 'files-read', 'create.perf'] },
  sketch: { files: [/^packages\/sketch\//, /src\/sketch\//, /ui\/(Sketch|sketch)/, /state\/(drawings|sketchSnap)/], specs: ['sketch', 'draw-page', 'draw-curves', 'draw-rules', 'draw-keys', 'draw-hand', 'remembers', 'advanced'] },
  modelling: { files: [/^packages\/(kernel|document|core|io)\//, /state\/(app|actions|design|model)\.ts$/, /ui\/(Inspector|FeatureInspector|SceneTree|Toolbar|NumberField|expr|PartTools|DocTabs|Overlays|MeasurePanel|Rulers|rulerScale|MainButton|SnapSettings|ToolPanel|ToolSize)/],
    specs: ['app', 'inspector', 'advanced', 'mechanical', 'export', 'cookie', 'detail', 'open-step', 'files-read', 'hardening', 'smoke', 'perf', 'edit-work.perf'] },
  editor: { files: [/src\/measure\//, /ui\/(MeshPicture|MeshSize|JoinModel|WayUpPanel|FacePanel|CarryLayer|ContextMenu|objectMenu|CutPanel|PartPicture|partMenus|partNotices|ModelText|SharedModel|SharedLine|sharedModel)/, /state\/(carry|chosenParts|oneUndo|stepsAhead|mesh|join|wayUp|part|modelColours|ghostMesh|placement|shared|read3mf|newest|snapping)/, /src\/ai\/(model|design|split)/],
    specs: ['measure-tile', 'one-undo', 'one-bar', 'one-editor', 'editor-tab', 'shared-model', 'mechanical', 'carry', 'join-model', 'mesh-paint', 'mesh-size', 'way-up', 'quick-moves', 'snapping', 'together', 'open-model-file', 'files-read', 'shared-safe', 'menu'] },
  view: { files: [/^packages\/render\//, /ui\/(View|view|SixViews|PhotorealPanel|LookInside|lookInside)/, /state\/(shownView)/], specs: ['view-cube', 'dark-view', 'view-moves', 'one-view', 'six-views', 'look-inside', 'render', 'viewport-edit', 'photo-colour', 'detail', 'perf', 'fingers', 'fingers-3d'] },
  split: { files: [/^packages\/mesh\//, /src\/split\//, /apps\/web\/split(Code|terBridge)\.ts$/, /state\/split/], specs: SPLIT },
  splitLocks: { files: [/split\/(LockUi|lockParts)/], specs: ['lock-parts'] },
  clips: { files: [/src\/clips\//, /^apps\/web\/clips\//], specs: ['clips', 'cut-tools'] },
  splitCompared: { files: [/split\/(CompareSplits|compareSplits|splitsKept)|plainSeams/], specs: ['compare-splits'] },
  splitSeamMoved: { files: [/split\/([sS]eam(Drag|Move|Plan|Panel)|recut)/], specs: ['drag-seam'] },
  splitKeptCut: { files: [/split\/([kK]eepCut|recut)/], specs: ['keep-cut'] },
  splitTools: { files: [/split\/tools\.css$/, /split\/(Free|free|Shift|shift|Hand|hand|Dots|dot|ToolFrame|Tool|tool|cutTool|walk|WalkPanel|lookBehind|pick|recipe|colourAsk|figure)/], specs: ['cut-tools', 'curve-edges', 'curve-behind', 'curve-over', 'fingers-3d', 'free', 'shift', 'clips', 'split-walk', 'stripe', 'split-memory', 'keyboard'] },
  splitKept: { files: [/split\/(OpenModel|savedPlan|recipe)/, /persistence\/src\/models/], specs: ['keep-safe'] },
  splitJoints: { files: [/split\/(Connectors|EyeSection|Joint|joint|join|Magnet|magnet|peg|FitTest|fitTest|TestGap|hold|HoldWords|goals|shell|rooms|restEngine)/, /mesh\/src\/(peg|roundPin|join|built|seat|gap|fit|magnet|room|ballEye)/i], specs: ['join-sliders', 'magnets', 'ball-eyes', 'fit-test', 'loose-pegs', 'round-pins', 'filament'] },
  splitPaint: { files: [/split\/(Paint|paint|PartColours|part(Colour|Paint)|Touch|touch|Sculpt|sculpt|clean|ink|groove|Groove|Filaments|asPrinted|BuyList)/, /mesh\/src\/(paint|groove|colour|foldShadow|clean|touch|sculpt|small(Details|Spots))/i], specs: ['clean-colors', 'touch', 'one-colour', 'fold-shadows', 'small-spots', 'sculpt', 'paint-filaments', 'groove-colors', 'stripe'] },
  splitReady: { files: [/split\/(Ready|ready|Rebuild|rebuilt|CheckParts|quick|kept|Kept|lighten|newSize|PlanSize|sizesView|shapeWork|plan|still|Still)/, /mesh\/src\/(repair|fill|check|lighten|simplif|rebuild|smooth)/i], specs: ['ready', 'parts-check', 'self-check', 'quick-preview', 'new-size', 'quick-reopen', 'quick-reopen-faults', 'quick-reopen.perf', 'big-models.perf'] },
  print: { files: [/src\/(print|printing)\//, /split\/(PrintSection|sheet|plates|layWords|beforePrint|onlyPart|apart)/, /ui\/(Print|print|Optimise|Plate|SimplePrinting|ToPrint)/, /^packages\/(bambu3mf|printopt)\//, /^tools\/(bambu|slicer|printopt)/, /state\/(lastPrinter|print|layouts)/, /export\//],
    specs: ['print-tile', 'print-tab', 'print-position', 'print-files', 'print-hand-plates', 'fingers-3d', 'print-ready', 'printing', 'print-layers', 'print-how', 'print-settings', 'print-order', 'print-orders', 'print-less', 'print-waste', 'print-where', 'h3c', 'print-ways', 'print-by-colour', 'print-look', 'print-check', 'print-post', 'print-contact', 'print-even', 'own-support', 'purge-shape', 'tower-use', 'export', 'one-check', 'split-paint'] },
  printers: { files: [/src\/printers\//, /^tools\/(printers|mqttListen|camera|pretendPrinter|add-printer)\./], specs: ['printer-link', 'print-tab'] },
  save: { files: [/ui\/(save\/|ExportDialog|FileSettings)/, /printing\/(exportQuality|fileSettings|fileReferee|fromFile|madeFiles|madeCode)/, /src\/export\//, /bambu3mf\/src\/(write|settings|fine|layers)/i], specs: ['export', 'export-quality', 'file-settings', 'save-extras', 'simple-finish', 'print-files'] },
  filaments: { files: [/^packages\/catalog\//, /^tools\/catalog\//, /src\/inventory\//, /ui\/(Filament|filament|MyFilaments|Colour|colour|LearnedEntries)/, /printing\/(filament|owned|spools|readList)/, /defaults\/src\/inventory/],
    specs: ['inventory', 'filament-picker', 'my-filaments', 'inventory-counter', 'inventory-assistant', 'order-pictures', 'photo-colour'] },
  learning: { files: [/^packages\/learning\//, /state\/(learn|printPhotos)/, /ui\/[lL]earned/, /inventory\/HowItCameOut/, /printing\/fitResults/, /print\/(byPrints|ByPrintsLine|BeforeHints)/, /split\/(printFacts|fileFacts|GapFromPrints)/], specs: ['learning', 'learned-prints', 'after-print'] },
  lessons: { files: [/src\/lessons\//], specs: ['lessons'] },
  phone: { files: [/src\/phone\//, /ui\/useNarrow/, /state\/phoneLayout/], specs: ['phone', 'phone-tabs', 'cookie-way', 'cookie-walk', 'phone-print', 'shared-folder', 'fingers', 'fingers-3d', 'narrow-bar', 'phone-3d'] },
  designs: { files: [/^packages\/persistence\//, /state\/(design[A-Z]|sharedDesigns|sharedLists|joinLists|projectFile|outstanding|fileKinds)/, /ui\/(MyDesigns|openPanel|nameList)/, /^tools\/(host|designFolder|ownerOnly)/i], specs: ['projects-safe', 'designs', 'shared-lists', 'shared-folder', 'first-set', 'remembers', 'fingers'] },
  settings: { files: [/ui\/(Settings|settings|Shortcuts|shortcuts|pageKeys|HelpMark|HelperNote|LayoutMenu|BarControls|StatusBar|Section|dialogFocus|keepFocus|Problem|icons|viewRoom|useFit|panelFor)/, /state\/(settings|shortcut|keyBindings|units|presets|ownSettings)/], specs: ['settings', 'panel-heights', 'shortcuts', 'presets', 'help-mark', 'a11y', 'a11y-flow', 'keyboard'] },
  assistant: { files: [/src\/ai\//, /apps\/web\/(assistServer|assistantServer|chatServer|mcpBridge|redraw)/, /ui\/RedrawPhoto/, /^tools\/(charm-mcp|start-charm-mcp|mcp-secrets)/, /docs\/ARTWORK_STYLE/], specs: ['assistant', 'ai-assist', 'six-views', 'simple-start', 'inventory-assistant'] },
  splitAssist: { files: [/split\/([aA]ssist(Box|Job|Cut|Run)?\.)/, /defaults\/src\/assist/], specs: ['ai-assist'] },
  generate: { files: [/src\/generate\//, /generateServer|image-to-3d|defaults\/src\/generate/], specs: ['generate'] },
  stickers: { files: [/src\/stickers\//, /^tools\/sticker/], specs: ['stickers', 'sticker-border'] },
};

/** Not sure what a change does (a new library, the settings of a tool): the program as a whole, one look at each part of it. */
export const WHOLE = ['smoke', 'app', 'tabs', 'cookie', 'cut-tools', 'print-tab', 'export', 'designs', 'inventory', 'editor-tab', 'shared-model', 'phone'];
