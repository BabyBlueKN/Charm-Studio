/**
 * What the vendor catalogue cannot read from a database: which folders make up a brand, which
 * preset belongs to which product, and the few facts taken by hand from a vendor's own page (each
 * with its address). Read by extract-vendors.ts.
 *
 * A preset is named here only when it is made for exactly that product. A matte, dual-colour or
 * high-speed relative of a product does not get the product's preset: it falls through to the
 * next source in the order described in packages/catalog/src/types.ts (SettingsKind).
 */

export interface PresetNames {
  /** Preset family in Bambu Studio, e.g. "SUNLU PLA+". */
  studio?: string;
  /** Folder in Polymaker's preset repository. */
  published?: string;
  /** Preset family in the OrcaSlicer filament library. */
  orca?: string;
}

export interface NamedProfile {
  /** Bambu Studio preset family the vendor names as the starting point. */
  base: string;
  /** Nozzle range (°C) to keep to, when the vendor gives one for this profile. */
  nozzle?: [number, number];
  /** Heated plate range (°C). */
  bed?: [number, number];
  /** Further values from the vendor's page, as Bambu Studio stores them. */
  values?: Record<string, string[]>;
  /** What the vendor changes in the profile, for the sentence shown in the app. */
  changes: boolean;
  url: string;
}

export interface SourceFolder {
  /** Folder in the Open Filament Database. */
  folder: string;
  /** Put before product names that do not start with it. */
  prefix: string;
  /** Keep only these products (names as in the database); all when left out. */
  only?: string[];
}

export interface BrandSource {
  id: string;
  name: string;
  /** Other words people may search for. */
  aliases?: string[];
  folders: SourceFolder[];
  /** Names as shown, for products whose database name is unclear ("folder:name" → name). */
  names?: Record<string, string>;
  /** Presets by shown product name. */
  presets?: Record<string, PresetNames>;
  named?: Record<string, NamedProfile>;
  /** Extra search words by shown product name. */
  productAliases?: Record<string, string[]>;
  /** Material of products the database files under another one, by shown name. */
  materials?: Record<string, string>;
  /** Colours in another folder that belong to a product of this brand ("folder:name" → shown name). */
  mergeColours?: Record<string, string>;
  /** Colours to leave out, by shown product name: repeats, and filaments that have a product of their own. */
  dropColours?: Record<string, string[]>;
  /** Take these products from SpoolmanDB (file name) as well. */
  spoolman?: string;
}

export interface HandProduct {
  brand: string;
  slug: string;
  name: string;
  type: string;
  densityGcm3: number;
  nozzle: [number, number];
  bed: [number, number];
  colours: [string, string][];
  presets: PresetNames;
  named?: NamedProfile;
  notes: { text: string; url: string }[];
  urls: string[];
}

const same = (...names: string[]): Record<string, PresetNames> => Object.fromEntries(names.map((n) => [n, { orca: n }]));
/** Products whose preset has the same name in Polymaker's repository and in the OrcaSlicer library. */
const pm = (map: Record<string, string>): Record<string, PresetNames> => Object.fromEntries(Object.entries(map).map(([shown, preset]) => [shown, { published: preset, orca: preset }]));

const VOXEL_PAGE = 'https://voxelpla.com/pages/preset-and-profiles';
const GFLEX_WIKI = 'https://wiki.polymaker.com/polymaker-products/polymaker-filaments/prime-materials/petg/polymaker-g-flex';

/**
 * The brands in the app, in the order shown (owner, 2026-12-15). Add a brand by adding its id here;
 * `KNOWN_BRANDS` already describes more than these.
 */
const OFFERED = ['polymaker', 'esun', 'sunlu', 'overture', 'elegoo', 'hatchbox', '3dfuel', 'creality', 'voxel', 'prusament'];

const KNOWN_BRANDS: BrandSource[] = [
  {
    id: 'polymaker',
    name: 'Polymaker',
    aliases: ['PolyTerra', 'PolyLite', 'Panchroma', 'Fiberon', 'PolyMax', 'PolySonic'],
    folders: [
      { folder: 'polylite', prefix: 'PolyLite' },
      { folder: 'panchroma', prefix: 'Panchroma' },
      { folder: 'polyflex', prefix: 'PolyFlex' },
      { folder: 'polymide', prefix: 'PolyMide' },
      { folder: 'polysonic', prefix: 'PolySonic' },
      { folder: 'fiberon', prefix: 'Fiberon' },
      {
        // "Metallic Polylite Silk ABS" is left out: the same two colours are in PolyLite Metallic ABS.
        // The "polymaker" folder repeats the sub-brands; only products that are in none of them are kept.
        folder: 'polymaker',
        prefix: 'Polymaker',
        only: [
          'PC', 'PC-ABS', 'PC-PBT', 'Polymax PC', 'PolyMax PC-FR', 'PETG CF', 'PETG', 'Polymax PETG', 'Creator Special Edition PLA', 'Draft PLA',
          'For Production Matte PLA', 'HT-PLA', 'HT-PLA-GF', 'Muted Panchroma Matte PLA', 'PLA', 'PLA PolyCast', 'Polymaker™ PLA Pro', 'PolyMax™ PLA',
          'Wood PLA', 'PVA PolyDissolve S1', 'PVA PolySupport for PA12', 'PolySupport for PLA', 'PVA', 'PolySmooth', 'Metallic Polylite Silk PLA',
        ],
      },
    ],
    names: {
      'panchroma:PLA Silk': 'Panchroma Silk PLA',
      'panchroma:PET CoPE': 'Panchroma CoPE',
      'panchroma:Gradient Galaxy': 'Panchroma Gradient Galaxy PLA',
      'fiberon:Fiberon ASA-CF 08': 'Fiberon ASA-CF08',
      'polymide:PA6 CoPa': 'PolyMide CoPA',
      'polymaker:Polymax PC': 'PolyMax PC',
      'polymaker:PolyMax PC-FR': 'PolyMax PC-FR',
      'polymaker:Polymax PETG': 'PolyMax PETG',
      'polymaker:Muted Panchroma Matte PLA': 'Panchroma Muted Matte PLA',
      'polymaker:PLA PolyCast': 'PolyCast',
      'polymaker:Polymaker™ PLA Pro': 'Polymaker PLA Pro',
      'polymaker:PolyMax™ PLA': 'PolyMax PLA',
      'polymaker:PVA PolyDissolve S1': 'PolyDissolve S1',
      'polymaker:PVA PolySupport for PA12': 'PolySupport for PA12',
      'polymaker:PolySupport for PLA': 'PolySupport for PLA',
      'polymaker:PolySmooth': 'PolySmooth',
      'polymaker:Metallic Polylite Silk PLA': 'PolyLite Metallic Silk PLA',
    },
    mergeColours: {
      'polymaker:Polylite ABS': 'PolyLite ABS',
      'polymaker:Polylite ASA': 'PolyLite ASA',
      'polymaker:Polylite PC': 'PolyLite PC',
      'polymaker:Polylite PETG': 'PolyLite PETG',
      'polymaker:Polylite PLA': 'PolyLite PLA',
      'polymaker:Polylite PLA CF': 'PolyLite PLA-CF',
      'polymaker:LW PolyLite PLA': 'PolyLite LW-PLA',
      'polymaker:Polymide Copa PA6': 'PolyMide CoPA',
      'polymaker:Dual Panchroma Matte PLA': 'Panchroma Dual Matte PLA',
      'polymaker:Neon Panchroma PLA': 'Panchroma Neon PLA',
      'polymaker:Panchroma Glow PLA': 'Panchroma Glow PLA',
      'polymaker:Panchroma Silk PLA': 'Panchroma Silk PLA',
      'polymaker:Satin Panchroma PLA': 'Panchroma Satin PLA',
      'polymaker:Polysonic PLA': 'PolySonic PLA',
    },
    // Filed under PVA in the database; Polymaker's own presets say PLA and PA, and they do not dissolve in water.
    materials: { 'PolySupport for PLA': 'PLA', 'PolySupport for PA12': 'PA' },
    productAliases: { 'Panchroma Matte PLA': ['PolyTerra PLA'] },
    presets: {
      'PolyLite ABS': { studio: 'PolyLite ABS', published: 'PolyLite ABS', orca: 'PolyLite ABS' },
      'PolyLite ASA': { studio: 'PolyLite ASA', orca: 'PolyLite ASA' },
      'PolyLite PETG': { studio: 'PolyLite PETG', published: 'PolyLite PETG', orca: 'PolyLite PETG' },
      'PolyLite PLA': { studio: 'PolyLite PLA', published: 'PolyLite PLA', orca: 'PolyLite PLA' },
      'Fiberon PA12-CF10': { studio: 'Fiberon PA12-CF', published: 'Fiberon PA12-CF10', orca: 'Fiberon PA12-CF10' },
      'Fiberon PA6-CF20': { studio: 'Fiberon PA6-CF', published: 'Fiberon PA6-CF20', orca: 'Fiberon PA6-CF20' },
      'Fiberon PA6-GF25': { studio: 'Fiberon PA6-GF', published: 'Fiberon PA6-GF25', orca: 'Fiberon PA6-GF25' },
      'Fiberon PA612-CF15': { studio: 'Fiberon PA612-CF', published: 'Fiberon PA612-CF15', orca: 'Fiberon PA612-CF15' },
      'Fiberon PET-CF17': { studio: 'Fiberon PET-CF', published: 'Fiberon PET-CF17', orca: 'Fiberon PET-CF17' },
      'Fiberon PETG-ESD': { studio: 'Fiberon PETG-ESD', published: 'Fiberon PETG-ESD', orca: 'Fiberon PETG-ESD' },
      'Fiberon PETG-rCF08': { studio: 'Fiberon PETG-rCF', published: 'Fiberon PETG-rCF08', orca: 'Fiberon PETG-rCF08' },
      'Panchroma Temp Shift PLA': { orca: 'Panchroma PLA Temp Shift' },
      ...pm({
        'PolyLite PC': 'PolyLite PC',
        'PolyLite Translucent PETG': 'PolyLite PETG Translucent',
        'PolyLite CosPLA Version A': 'PolyLite CosPLA',
        'PolyLite CosPLA Version B': 'PolyLite CosPLA',
        'PolyLite LW-PLA': 'PolyLite LW-PLA',
        'PolyLite Metallic PLA Pro': 'PolyLite PLA Pro Metallic',
        'PolyLite PLA-CF': 'PolyLite PLA-CF',
        'PolyLite PLA Pro': 'PolyLite PLA Pro',
        'Panchroma CoPE': 'Panchroma CoPE',
        'Panchroma Basic PLA': 'Panchroma PLA',
        'Panchroma Celestial PLA': 'Panchroma PLA Celestial',
        'Panchroma Galaxy PLA': 'Panchroma PLA Galaxy',
        'Panchroma Glow PLA': 'Panchroma PLA Glow',
        'Panchroma Luminous PLA': 'Panchroma PLA Luminous',
        'Panchroma Marble PLA': 'Panchroma PLA Marble',
        'Panchroma Matte PLA': 'Panchroma PLA Matte',
        'Panchroma Metallic PLA': 'Panchroma PLA Metallic',
        'Panchroma Neon PLA': 'Panchroma PLA Neon',
        'Panchroma Satin PLA': 'Panchroma PLA Satin',
        'Panchroma Silk PLA': 'Panchroma PLA Silk',
        'Panchroma Starlight PLA': 'Panchroma PLA Starlight',
        'Panchroma Translucent PLA': 'Panchroma PLA Translucent',
        'Panchroma UV Shift PLA': 'Panchroma PLA UV Shift',
        'PolyFlex TPU95': 'PolyFlex TPU95',
        'PolyFlex TPU95-HF': 'PolyFlex TPU95-HF',
        'Fiberon ASA-CF08': 'Fiberon ASA-CF08',
        'Fiberon PA612-ESD': 'Fiberon PA612-ESD',
        'Fiberon PPS-CF10': 'Fiberon PPS-CF10',
        'Fiberon PPS-GF20': 'Fiberon PPS-GF20',
        'PolyMax PC': 'PolyMax PC',
        'PolyMax PETG': 'PolyMax PETG',
        'PolyMax PLA': 'PolyMax PLA',
        'Polymaker PETG': 'Polymaker PETG',
        'Polymaker HT-PLA': 'Polymaker HT-PLA',
        'Polymaker HT-PLA-GF': 'Polymaker HT-PLA-GF',
        'Polymaker PLA': 'Polymaker PLA',
        'Polymaker PLA Pro': 'Polymaker PLA Pro',
        'PolyCast': 'PolyCast',
        'PolySmooth': 'PolySmooth',
        'PolySupport for PLA': 'PolySupport',
        'PolySupport for PA12': 'PolySupport for PA12',
      }),
    },
  },
  {
    id: 'esun',
    name: 'eSUN',
    folders: [{ folder: 'esun_3d', prefix: 'eSUN' }],
    presets: {
      'eSUN PLA+': { studio: 'eSUN PLA+', orca: 'eSUN PLA+' },
      'eSUN PLA-LW': { orca: 'eSUN ePLA-LW' },
      ...same('eSUN PETG', 'eSUN PLA-Basic', 'eSUN PLA-Marble', 'eSUN PLA-Matte'),
    },
  },
  {
    id: 'sunlu',
    name: 'SUNLU',
    folders: [{ folder: 'sunlu', prefix: 'SUNLU' }],
    presets: {
      'SUNLU PETG': { studio: 'SUNLU PETG', orca: 'SUNLU PETG' },
      'SUNLU PLA Matte': { studio: 'SUNLU PLA Matte', orca: 'SUNLU PLA Matte' },
      'SUNLU PLA+': { studio: 'SUNLU PLA+', orca: 'SUNLU PLA+' },
      'SUNLU PLA+ 2.0': { studio: 'SUNLU PLA+ 2.0', orca: 'SUNLU PLA+ 2.0' },
      'SUNLU Silk PLA+': { studio: 'SUNLU Silk PLA+', orca: 'SUNLU Silk PLA+' },
      'SUNLU PLA Wood': { studio: 'SUNLU Wood PLA', orca: 'SUNLU Wood PLA' },
    },
  },
  {
    id: '3dfuel',
    name: '3D-Fuel',
    aliases: ['3D Fuel', '3DFuel'],
    folders: [{ folder: '3d_fuel', prefix: '3D-Fuel' }],
    presets: {
      ...same('3D-Fuel Pro PCTG', '3D-Fuel Pro PETG'),
      '3D-Fuel Standard PLA+': { orca: '3D-Fuel Standard PLA' },
      '3D-Fuel Tough Pro PLA+': { orca: '3D-Fuel Tough Pro PLA' },
    },
  },
  {
    id: 'voxel',
    name: 'Voxel PLA',
    aliases: ['VOXELPLA', 'VOXELPETG'],
    folders: [{ folder: 'voxel_pla', prefix: 'Voxel' }],
    names: { 'voxel_pla:PLA': 'VOXELPLA+', 'voxel_pla:PETG': 'VOXELPETG+ HS' },
    named: {
      'VOXELPLA+': { base: 'Bambu PLA Basic', changes: false, url: VOXEL_PAGE },
      'VOXELPETG+ HS': { base: 'Bambu PETG HF', nozzle: [255, 255], changes: true, url: VOXEL_PAGE },
    },
  },
  {
    id: 'overture',
    name: 'Overture',
    folders: [{ folder: 'overture', prefix: 'Overture' }],
    presets: {
      'Overture PLA': { studio: 'Overture PLA', orca: 'Overture PLA' },
      'Overture Matte PLA': { studio: 'Overture Matte PLA', orca: 'Overture Matte PLA' },
      'Overture PLA Air': { orca: 'Overture Air PLA' },
      'Overture PLA Easy': { orca: 'Overture Easy PLA' },
      'Overture PLA Professional': { orca: 'Overture PLA Pro' },
      'Overture PLA Rock': { orca: 'Overture Rock PLA' },
      'Overture PLA Super': { orca: 'Overture Super PLA+' },
      ...same('Overture ABS Basic', 'Overture ASA', 'Overture Silk PLA', 'Overture TPU'),
    },
  },
  {
    id: 'elegoo',
    name: 'Elegoo',
    folders: [{ folder: 'elegoo', prefix: 'Elegoo' }],
    names: {
      'elegoo:PLA MATTE': 'Elegoo PLA Matte',
      'elegoo:PLA Plus': 'Elegoo PLA+',
      'elegoo:RAPID PLA Plus': 'Elegoo Rapid PLA+',
      'elegoo:RAPID PETG': 'Elegoo Rapid PETG',
      'elegoo:Galaxy PLA': 'Elegoo PLA Galaxy',
      'elegoo:Silk PLA': 'Elegoo PLA Silk',
    },
    presets: same(
      'Elegoo ABS', 'Elegoo ASA', 'Elegoo PAHT-CF', 'Elegoo PC', 'Elegoo PETG', 'Elegoo PETG-CF', 'Elegoo PETG-GF', 'Elegoo PETG PRO', 'Elegoo PETG Translucent', 'Elegoo Rapid PETG',
      'Elegoo PLA Galaxy', 'Elegoo PLA', 'Elegoo PLA Basic', 'Elegoo PLA-CF', 'Elegoo PLA Matte', 'Elegoo PLA+', 'Elegoo PLA PRO', 'Elegoo PLA Sparkle', 'Elegoo PLA Wood', 'Elegoo Rapid PLA+', 'Elegoo PLA Silk',
      'Elegoo Rapid TPU 95A', 'Elegoo TPU 95A',
    ),
  },
  { id: 'hatchbox', name: 'Hatchbox', folders: [{ folder: 'hatchbox', prefix: 'Hatchbox' }] },
  {
    id: 'prusament',
    name: 'Prusament',
    aliases: ['Prusa'],
    folders: [{ folder: 'prusament', prefix: 'Prusament' }],
    dropColours: {
      'Prusament PETG': ['Magnetite 40% Grey', 'Tungsten 75%', 'Prusa Galaxy Black (NFC)', 'Prusa Orange (NFC)'],
      'Prusament PLA': ['Lime Green', 'Ms. Pink', 'My Silverness', 'Oh My Gold', 'Pearl White', 'Royal Blue', 'Viva La Bronze', 'r Algae Pigment', 'r Corn Pigment', 'r Risotto Pigment', 'r Wine Pigment', 'Recycled'],
    },
  },
  { id: 'creality', name: 'Creality', folders: [{ folder: 'creality', prefix: 'Creality' }] },
  { id: 'inland', name: 'Inland', aliases: ['Micro Center'], folders: [{ folder: 'inland', prefix: 'Inland' }] },
  {
    id: 'jayo',
    name: 'JAYO',
    folders: [{ folder: 'jayo', prefix: 'JAYO' }],
    names: { 'jayo:Jayo PLA Wood Filaments': 'JAYO PLA Wood' },
    presets: same('JAYO PETG', 'JAYO PLA'),
  },
  { id: 'anycubic', name: 'Anycubic', folders: [{ folder: 'anycubic', prefix: 'Anycubic' }] },
  { id: 'eryone', name: 'Eryone', folders: [{ folder: 'eryone', prefix: 'Eryone' }] },
  { id: 'amazonbasics', name: 'Amazon Basics', aliases: ['AmazonBasics'], folders: [{ folder: 'amazonbasics', prefix: 'Amazon Basics' }], spoolman: 'AmazonBasics.json' },
  // Beyond the brands asked for: the same database covers these with many named colours.
  { id: 'amolen', name: 'Amolen', folders: [{ folder: 'amolen', prefix: 'Amolen' }] },
  { id: 'atomic', name: 'Atomic Filament', folders: [{ folder: 'atomic_filament', prefix: 'Atomic' }] },
  { id: 'colorfabb', name: 'colorFabb', folders: [{ folder: 'colorfabb', prefix: 'colorFabb' }] },
  { id: 'cookiecad', name: 'Cookiecad', folders: [{ folder: 'cookiecad', prefix: 'Cookiecad' }] },
  { id: 'flashforge', name: 'Flashforge', folders: [{ folder: 'flashforge', prefix: 'Flashforge' }] },
  { id: 'geeetech', name: 'Geeetech', folders: [{ folder: 'geeetech', prefix: 'Geeetech' }] },
  { id: 'kingroon', name: 'Kingroon', folders: [{ folder: 'kingroon', prefix: 'Kingroon' }] },
  { id: 'matterhackers', name: 'MatterHackers', folders: [{ folder: 'matterhackers', prefix: 'MatterHackers' }] },
  { id: 'numakers', name: 'Numakers', folders: [{ folder: 'numakers', prefix: 'Numakers' }], presets: same('Numakers PLA+') },
  { id: 'protopasta', name: 'Protopasta', aliases: ['Proto-pasta'], folders: [{ folder: 'protopasta', prefix: 'Protopasta' }] },
  { id: 'tinmorry', name: 'TINMORRY', folders: [{ folder: 'tinmorry', prefix: 'TINMORRY' }] },
];

export const BRANDS: BrandSource[] = OFFERED.map((id) => {
  const b = KNOWN_BRANDS.find((x) => x.id === id);
  if (!b) throw new Error(`Describe the brand "${id}" in KNOWN_BRANDS first.`);
  return b;
});

/** Products that are in no database yet, from the vendor's own pages. */
export const HAND_PRODUCTS: HandProduct[] = [
  {
    brand: 'polymaker',
    slug: 'g-flex',
    name: 'Polymaker G-Flex PETG',
    type: 'PETG',
    densityGcm3: 1.25,
    nozzle: [230, 240],
    bed: [70, 70],
    colours: [['Black', '#070808'], ['White', '#F0EFEA'], ['Grey', '#8A8C94'], ['Red', '#F92925'], ['Yellow', '#EEF205'], ['Blue', '#0163A6']],
    presets: { published: 'Polymaker G-Flex PETG' },
    // The vendor's page names Bambu PLA Silk as the starting profile on Bambu Lab printers.
    named: {
      base: 'Bambu PLA Silk',
      nozzle: [230, 240],
      bed: [70, 70],
      values: {
        cool_plate_temp: ['0'],
        cool_plate_temp_initial_layer: ['0'],
        supertack_plate_temp: ['0'],
        supertack_plate_temp_initial_layer: ['0'],
        eng_plate_temp: ['70'],
        eng_plate_temp_initial_layer: ['70'],
        fan_min_speed: ['0'],
        fan_max_speed: ['90'],
        overhang_fan_speed: ['90'],
        filament_flow_ratio: ['1'],
      },
      changes: true,
      url: GFLEX_WIKI,
    },
    notes: [{ text: 'Polymaker says G-Flex is not intended for contact with food or the mouth.', url: GFLEX_WIKI }],
    urls: [GFLEX_WIKI, 'https://shop.polymaker.com/products/polymaker-gflex-petg'],
  },
];
