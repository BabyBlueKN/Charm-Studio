/**
 * The print settings of a Bambu Studio or OrcaSlicer project that this app can carry into its own files, in
 * plain words and with the values that are allowed (W-26d). A setting that is not in this list, or has a value
 * that is not allowed here, is never written: whoever reads a file names it as not used.
 *
 * The values were checked against the installed Bambu Studio 02.09.02.65 (`tools/bambu/check-file-settings.ts`):
 * it keeps each of them, and quietly puts another one in place of a value it does not know, so an unknown value
 * must not reach it.
 */
import type { FileValue as PrintValue } from '@charm-studio/document';

export type SettingGroup = 'layers' | 'walls' | 'infill' | 'support' | 'brim' | 'surface' | 'shape' | 'colours' | 'speed' | 'width';

export interface PrintSetting {
  group: SettingGroup;
  /** Plain name, as it is shown. */
  label: string;
  /** Where it can be set: the whole print only, also for an object, or also for a part of an object and a height range. */
  scope: 'print' | 'object' | 'part';
  /** Only right for the printer and nozzle it was made with (speeds, line widths). */
  own?: true;
  kind: 'number' | 'whole' | 'yesno' | 'choice' | 'filament';
  /** Shown after the number. */
  unit?: string;
  min?: number;
  positiveSpeed?: true;
  max?: number;
  /** The number may be a share, written with a percent sign: 'only' when it always is. */
  percent?: 'only' | 'also';
  /** Allowed words, each in plain English. */
  choices?: Readonly<Record<string, string>>;
}

const setting = (group: SettingGroup, scope: PrintSetting['scope'], label: string, rest: Omit<PrintSetting, 'group' | 'scope' | 'label'>): PrintSetting => ({ group, scope, label, ...rest });
const mm = (max: number, min = 0) => ({ kind: 'number' as const, unit: 'mm', min, max });
const whole = (max: number, min = 0) => ({ kind: 'whole' as const, min, max });
const share = (max = 100) => ({ kind: 'number' as const, percent: 'only' as const, min: 0, max });
const angle = { kind: 'number' as const, unit: '°', min: 0, max: 360 };
const yesno = { kind: 'yesno' as const };
const choice = (choices: Record<string, string>) => ({ kind: 'choice' as const, choices });
const filament = { kind: 'filament' as const };
const speed = { kind: 'number' as const, unit: 'mm/s', positiveSpeed: true as const, max: 2000, own: true as const };
const speedOrShare = { ...speed, percent: 'also' as const };
/** In Bambu Studio 0 means here: no slower over overhangs, and small walls by itself. */
const speedOrNone = { kind: 'number' as const, unit: speed.unit, min: 0, max: speed.max, own: true as const };
const push = { kind: 'number' as const, unit: 'mm/s²', min: 0, max: 100000, own: true as const, percent: 'also' as const };
const mmOrShare = (max: number) => ({ ...mm(max), percent: 'also' as const });
const jerk = { kind: 'number' as const, unit: 'mm/s', min: 0, max: 100, own: true as const };
const flow = { kind: 'number' as const, min: 0.1, max: 2 };
const width = { kind: 'number' as const, unit: 'mm', min: 0, max: 5, own: true as const };

const FILLINGS = {
  concentric: 'rings', 'zig-zag': 'straight lines', grid: 'grid', line: 'lines', cubic: 'cubes', triangles: 'triangles',
  'tri-hexagon': 'triangles and hexagons', gyroid: 'gyroid (wavy)', honeycomb: 'honeycomb', adaptivecubic: 'cubes, finer near the outside',
  alignedrectilinear: 'straight lines, all one way', '3dhoneycomb': '3D honeycomb', hilbertcurve: 'Hilbert curve', archimedeanchords: 'spiral',
  octagramspiral: 'star spiral', supportcubic: 'cubes, only to hold up the top', lightning: 'lightning (very little)', crosshatch: 'cross hatch',
  zigzag: 'zigzag', crosszag: 'crossed zigzag', lockedzag: 'locked zigzag', '2dlattice': 'lattice',
};
const FACES = {
  concentric: 'rings', 'zig-zag': 'straight lines', monotonic: 'even lines', monotonicline: 'even single lines',
  alignedrectilinear: 'straight lines, all one way', hilbertcurve: 'Hilbert curve', archimedeanchords: 'spiral', octagramspiral: 'star spiral',
};

export const PRINT_SETTINGS: Readonly<Record<string, PrintSetting>> = {
  // Layers
  layer_height: setting('layers', 'object', 'Layer height', mm(2, 0.01)),
  initial_layer_print_height: setting('layers', 'print', 'First layer', mm(2, 0.01)),

  // Walls, top and bottom
  wall_loops: setting('walls', 'part', 'Walls', whole(1000)),
  top_shell_layers: setting('walls', 'part', 'Solid layers on top', whole(1000)),
  top_shell_thickness: setting('walls', 'part', 'Least thickness on top', mm(100)),
  bottom_shell_layers: setting('walls', 'part', 'Solid layers at the bottom', whole(1000)),
  bottom_shell_thickness: setting('walls', 'part', 'Least thickness at the bottom', mm(100)),
  wall_sequence: setting('walls', 'part', 'Order of the walls', choice({ 'inner wall/outer wall': 'inside first', 'outer wall/inner wall': 'outside first', 'inner-outer-inner wall': 'inside, outside, inside' })),
  wall_generator: setting('walls', 'object', 'How walls are drawn', choice({ classic: 'one line width', arachne: 'line width follows the shape' })),
  is_infill_first: setting('walls', 'part', 'Filling before walls', yesno),
  alternate_extra_wall: setting('walls', 'part', 'An extra wall on every other layer', yesno),
  detect_thin_wall: setting('walls', 'part', 'Look for thin walls', yesno),
  detect_overhang_wall: setting('walls', 'part', 'Look for overhanging walls', yesno),
  only_one_wall_first_layer: setting('walls', 'part', 'Only one wall on the first layer', yesno),
  top_one_wall_type: setting('walls', 'part', 'Only one wall on top', choice({ 'not apply': 'no', 'all top': 'on every flat top', topmost: 'on the very top' })),
  ensure_vertical_shell_thickness: setting('walls', 'part', 'Keep slopes as thick as walls', choice({ disabled: 'no', partial: 'partly', enabled: 'yes' })),
  reduce_crossing_wall: setting('walls', 'print', 'Go around walls when moving', yesno),
  avoid_crossing_wall_includes_support: setting('walls', 'print', 'Go around supports too when moving', yesno),
  max_travel_detour_distance: setting('walls', 'print', 'Longest way around', mmOrShare(1000)),
  detect_floating_vertical_shell: setting('walls', 'part', 'Look for walls that start in the air', yesno),
  embedding_wall_into_infill: setting('walls', 'part', 'Hold inner walls in the filling', yesno),
  interface_shells: setting('walls', 'object', 'Walls between parts that touch', yesno),
  min_bead_width: setting('walls', 'object', 'Thinnest line of a wall', share(1000)),
  min_feature_size: setting('walls', 'object', 'Thinnest detail that is printed', share(1000)),
  wall_distribution_count: setting('walls', 'object', 'Walls that change their width', whole(1000, 1)),
  wall_transition_angle: setting('walls', 'object', 'Angle where the number of walls changes', { kind: 'number', unit: '°', min: 1, max: 59 }),
  wall_transition_filter_deviation: setting('walls', 'object', 'Margin where the number of walls changes', share(1000)),
  wall_transition_length: setting('walls', 'object', 'Length where the number of walls changes', share(1000)),

  // Filling
  sparse_infill_density: setting('infill', 'part', 'Filling', share()),
  sparse_infill_pattern: setting('infill', 'part', 'Filling pattern', choice(FILLINGS)),
  infill_direction: setting('infill', 'part', 'Direction of the filling', angle),
  infill_wall_overlap: setting('infill', 'part', 'Overlap of filling and walls', share()),
  infill_combination: setting('infill', 'part', 'Print the filling every few layers', yesno),
  minimum_sparse_infill_area: setting('infill', 'part', 'Fill small areas solid below', { kind: 'number', unit: 'mm²', min: 0, max: 10000 }),
  top_surface_pattern: setting('infill', 'part', 'Pattern of the top', choice(FACES)),
  bottom_surface_pattern: setting('infill', 'part', 'Pattern of the bottom', choice(FACES)),
  internal_solid_infill_pattern: setting('infill', 'part', 'Pattern of solid layers inside', choice(FACES)),
  bridge_flow: setting('infill', 'part', 'Flow over gaps', { kind: 'number', min: 0.1, max: 2 }),
  thick_bridges: setting('infill', 'object', 'Thick lines over gaps', yesno),
  sparse_infill_anchor: setting('infill', 'part', 'Hold of the filling on the walls', mmOrShare(1000)),
  sparse_infill_anchor_max: setting('infill', 'part', 'Longest hold of the filling on the walls', mmOrShare(1000)),
  fill_multiline: setting('infill', 'part', 'Lines beside each other in the filling', whole(10, 1)),
  infill_rotate_step: setting('infill', 'part', 'Turn the filling on each layer', { kind: 'number', unit: '°', min: 0, max: 360 }),
  infill_shift_step: setting('infill', 'part', 'Move the filling on each layer', mm(10)),
  symmetric_infill_y_axis: setting('infill', 'part', 'Filling mirrored left and right', yesno),
  sparse_infill_lattice_angle_1: setting('infill', 'part', 'First direction of the lattice', { kind: 'number', unit: '°', min: -75, max: 75 }),
  sparse_infill_lattice_angle_2: setting('infill', 'part', 'Second direction of the lattice', { kind: 'number', unit: '°', min: -75, max: 75 }),
  infill_instead_top_bottom_surfaces: setting('infill', 'part', 'Filling in place of top and bottom', yesno),
  filter_out_gap_fill: setting('infill', 'part', 'Leave out gaps shorter than', mm(1000)),
  detect_narrow_internal_solid_infill: setting('infill', 'part', 'Look for narrow solid places', yesno),
  bridge_angle: setting('infill', 'part', 'Direction over gaps', angle),
  top_surface_density: setting('infill', 'part', 'Density of the top', share()),
  bottom_surface_density: setting('infill', 'part', 'Density of the bottom', share()),
  print_flow_ratio: setting('infill', 'part', 'Flow', flow),
  top_solid_infill_flow_ratio: setting('infill', 'part', 'Flow of the top', flow),
  initial_layer_flow_ratio: setting('infill', 'part', 'Flow of the first layer', flow),

  // Supports
  enable_support: setting('support', 'object', 'Supports', yesno),
  support_type: setting('support', 'object', 'Kind of support', choice({ 'normal(auto)': 'normal, placed automatically', 'tree(auto)': 'tree, placed automatically', 'normal(manual)': 'normal, only where painted', 'tree(manual)': 'tree, only where painted' })),
  support_style: setting('support', 'object', 'Style of support', choice({ default: 'standard', grid: 'grid', snug: 'close to the part', tree_slim: 'thin tree', tree_strong: 'strong tree', tree_hybrid: 'tree and grid', tree_organic: 'smooth tree' })),
  support_threshold_angle: setting('support', 'object', 'Support slopes flatter than', { kind: 'number', unit: '°', min: 0, max: 90 }),
  support_on_build_plate_only: setting('support', 'object', 'Supports stand on the plate only', yesno),
  support_critical_regions_only: setting('support', 'object', 'Support only what cannot do without', yesno),
  support_remove_small_overhang: setting('support', 'object', 'Leave small overhangs without support', yesno),
  support_top_z_distance: setting('support', 'object', 'Gap between support and part, above', mm(10)),
  support_bottom_z_distance: setting('support', 'object', 'Gap between support and part, below', mm(10)),
  support_object_xy_distance: setting('support', 'object', 'Gap between support and part, sideways', mm(10)),
  support_base_pattern: setting('support', 'object', 'Pattern of the support', choice({ default: 'standard', rectilinear: 'straight lines', 'rectilinear-grid': 'grid', honeycomb: 'honeycomb', lightning: 'lightning', hollow: 'hollow' })),
  support_base_pattern_spacing: setting('support', 'object', 'Space between support lines', mm(100)),
  support_interface_top_layers: setting('support', 'object', 'Smooth support layers under the part', whole(100)),
  support_interface_bottom_layers: setting('support', 'object', 'Smooth support layers on the part', whole(100, -1)),
  support_interface_spacing: setting('support', 'object', 'Space between lines under the part', mm(100)),
  support_interface_pattern: setting('support', 'object', 'Pattern under the part', choice({ auto: 'automatic', rectilinear: 'straight lines', concentric: 'rings', rectilinear_interlaced: 'crossed lines', grid: 'grid' })),
  support_expansion: setting('support', 'object', 'Make supports wider by', mm(100, -100)),
  enforce_support_layers: setting('support', 'object', 'Always support the first layers', whole(5000)),
  independent_support_layer_height: setting('support', 'print', 'Supports have their own layer height', yesno),
  bridge_no_support: setting('support', 'object', 'No support under bridges', yesno),
  max_bridge_length: setting('support', 'object', 'Longest bridge without support', mm(1000)),
  tree_support_branch_angle: setting('support', 'object', 'Angle of tree branches', { kind: 'number', unit: '°', min: 0, max: 90 }),
  tree_support_branch_distance: setting('support', 'object', 'Space between tree branches', mm(100)),
  tree_support_branch_diameter: setting('support', 'object', 'Thickness of tree branches', mm(100)),
  tree_support_wall_count: setting('support', 'object', 'Walls of tree branches', whole(100, -1)),
  raft_layers: setting('support', 'object', 'Layers of a raft under the part', whole(100)),
  raft_contact_distance: setting('support', 'object', 'Gap between raft and part', mm(10)),
  raft_expansion: setting('support', 'object', 'Make the raft wider by', mm(100)),
  raft_first_layer_density: setting('support', 'object', 'Density of the first raft layer', share()),
  raft_first_layer_expansion: setting('support', 'object', 'Make the first raft layer wider by', mm(100, -1)),
  support_angle: setting('support', 'object', 'Direction of the support', { kind: 'number', unit: '°', min: 0, max: 359 }),
  support_bottom_interface_spacing: setting('support', 'object', 'Space between lines on the part', mm(100)),
  support_interface_loop_pattern: setting('support', 'object', 'A ring around the smooth support layers', yesno),
  support_interface_not_for_body: setting('support', 'object', 'Keep the touching filament out of the rest', yesno),
  support_object_first_layer_gap: setting('support', 'object', 'Gap between support and part on the first layer', mm(10)),
  top_z_overrides_xy_distance: setting('support', 'object', 'The gap above counts more than the one sideways', yesno),
  tree_support_branch_diameter_angle: setting('support', 'object', 'Tree branches grow thicker by', { kind: 'number', unit: '°', min: 0, max: 15 }),
  tree_support_tip_diameter: setting('support', 'object', 'Thickness of the branch tips', mm(100, 0.1)),
  enable_support_ironing: setting('support', 'object', 'Smooth the support under the part', yesno),
  support_ironing_pattern: setting('support', 'object', 'Pattern when smoothing the support', choice({ 'zig-zag': 'straight lines', concentric: 'rings' })),
  support_ironing_flow: setting('support', 'object', 'Flow when smoothing the support', share()),
  support_ironing_spacing: setting('support', 'object', 'Space between smoothing lines on the support', mm(1)),
  support_ironing_inset: setting('support', 'object', 'Smoothing stays away from the edge of the support', mm(100)),
  support_ironing_direction: setting('support', 'object', 'Direction when smoothing the support', angle),
  support_filament: setting('support', 'object', 'Filament for supports', filament),
  support_interface_filament: setting('support', 'object', 'Filament where support touches', filament),

  // Holding on to the plate
  brim_type: setting('brim', 'object', 'Brim', choice({ auto_brim: 'automatic', brim_ears: 'ears placed by hand', outer_only: 'a ring around the outside', inner_only: 'a ring inside holes', outer_and_inner: 'rings outside and inside', no_brim: 'none' })),
  brim_width: setting('brim', 'object', 'Width of the brim', mm(100)),
  brim_object_gap: setting('brim', 'object', 'Gap between brim and part', mm(2)),
  skirt_loops: setting('brim', 'print', 'Lines around the parts before printing', whole(10)),
  skirt_height: setting('brim', 'print', 'Layers of those lines', whole(10000)),
  skirt_distance: setting('brim', 'print', 'Distance of those lines', mm(60)),

  // Surface
  seam_position: setting('surface', 'object', 'Where each layer starts', choice({ nearest: 'at the nearest corner', aligned: 'lined up', back: 'at the back', random: 'scattered' })),
  ironing_type: setting('surface', 'part', 'Smooth the top', choice({ 'no ironing': 'no', top: 'every flat top', topmost: 'only the very top', solid: 'every solid layer' })),
  ironing_pattern: setting('surface', 'part', 'Pattern when smoothing', choice({ 'zig-zag': 'straight lines', concentric: 'rings' })),
  ironing_flow: setting('surface', 'part', 'Flow when smoothing', share()),
  ironing_spacing: setting('surface', 'part', 'Space between smoothing lines', mm(1)),
  ironing_inset: setting('surface', 'part', 'Smoothing stays away from the edge', mm(100)),
  ironing_direction: setting('surface', 'part', 'Direction when smoothing', angle),
  fuzzy_skin: setting('surface', 'part', 'Rough skin', choice({ none: 'no', external: 'on the outside', all: 'on the outside and in holes', allwalls: 'on every wall', disabled_fuzzy: 'never' })),
  fuzzy_skin_thickness: setting('surface', 'part', 'Depth of the rough skin', mm(1)),
  fuzzy_skin_point_distance: setting('surface', 'part', 'Space between rough points', mm(5)),
  fuzzy_skin_first_layer: setting('surface', 'part', 'Rough skin on the first layer', yesno),
  fuzzy_skin_mode: setting('surface', 'part', 'How the rough skin is made', choice({ displacement: 'by moving', extrusion: 'by more and less plastic', combined: 'by both' })),
  fuzzy_skin_noise_type: setting('surface', 'part', 'Look of the rough skin', choice({ classic: 'classic', perlin: 'soft waves', billow: 'clouds', ridgedmulti: 'ridges', voronoi: 'patches' })),
  fuzzy_skin_scale: setting('surface', 'part', 'Size of the rough pattern', mm(500, 0.1)),
  fuzzy_skin_octaves: setting('surface', 'part', 'Detail of the rough pattern', whole(16, 1)),
  fuzzy_skin_persistence: setting('surface', 'part', 'Strength of the fine detail', { kind: 'number', min: 0.01, max: 1 }),
  seam_placement_away_from_overhangs: setting('surface', 'object', 'Start layers away from overhangs', yesno),
  seam_gap: setting('surface', 'object', 'Gap where a layer starts and ends', share(1000)),
  seam_slope_type: setting('surface', 'part', 'Sloped start of layers', choice({ none: 'no', external: 'on the outside', all: 'on the outside and in holes' })),
  seam_slope_conditional: setting('surface', 'part', 'Sloped start only on smooth walls', yesno),
  scarf_angle_threshold: setting('surface', 'part', 'Smooth is flatter than', { kind: 'whole', unit: '°', min: 0, max: 180 }),
  seam_slope_entire_loop: setting('surface', 'part', 'Slope all the way around', yesno),
  seam_slope_inner_walls: setting('surface', 'part', 'Sloped start of inner walls', yesno),
  seam_slope_start_height: setting('surface', 'part', 'Height where the slope starts', mmOrShare(2)),
  seam_slope_gap: setting('surface', 'part', 'Gap of the sloped start', mmOrShare(10)),
  seam_slope_min_length: setting('surface', 'part', 'Length of the slope', mm(1000)),
  seam_slope_steps: setting('surface', 'part', 'Steps of the slope', whole(1000, 1)),
  override_filament_scarf_seam_setting: setting('surface', 'part', 'Sloped start for every filament', yesno),
  role_base_wipe_speed: setting('surface', 'object', 'Wipe as fast as the line before', yesno),
  wipe_speed: setting('surface', 'object', 'Speed when wiping', { ...share(1000), own: true }),
  spiral_mode: setting('surface', 'print', 'Vase: one wall in a spiral', yesno),
  spiral_mode_smooth: setting('surface', 'print', 'Smooth spiral', yesno),

  // Size and accuracy
  xy_hole_compensation: setting('shape', 'object', 'Make holes bigger by', mm(2, -2)),
  xy_contour_compensation: setting('shape', 'object', 'Make the outside bigger by', mm(2, -2)),
  elefant_foot_compensation: setting('shape', 'object', 'Pull in the first layer by', mm(5)),
  precise_outer_wall: setting('shape', 'object', 'Exact outer wall', yesno),
  precise_z_height: setting('shape', 'object', 'Exact height', yesno),
  slice_closing_radius: setting('shape', 'object', 'Close gaps smaller than', mm(5)),
  resolution: setting('shape', 'print', 'Finest detail', mm(1)),
  enable_arc_fitting: setting('shape', 'print', 'Draw curves as arcs', yesno),
  enable_circle_compensation: setting('shape', 'object', 'Correct round holes', yesno),
  interlocking_beam: setting('shape', 'object', 'Lock two materials into each other', yesno),
  interlocking_beam_width: setting('shape', 'object', 'Width of that lock', mm(10, 0.01)),
  interlocking_beam_layer_count: setting('shape', 'object', 'Layers of that lock', whole(100, 1)),
  interlocking_depth: setting('shape', 'object', 'Depth of that lock', whole(100, 1)),
  interlocking_boundary_avoidance: setting('shape', 'object', 'That lock stays away from the outside', whole(100)),
  interlocking_orientation: setting('shape', 'object', 'Direction of that lock', { kind: 'number', unit: '°', min: 0, max: 360 }),
  mmu_segmented_region_max_width: setting('shape', 'object', 'Deepest painted color', mm(100)),
  mmu_segmented_region_interlocking_depth: setting('shape', 'object', 'Painted colors reach into each other by', mm(100)),

  // Order
  print_sequence: setting('layers', 'print', 'Order of printing', choice({ 'by layer': 'all parts together, layer by layer', 'by object': 'one part after another' })),
  timelapse_type: setting('layers', 'print', 'Time-lapse pictures', choice({ '0': 'normal', '1': 'smooth (parks the nozzle on each layer)' })),

  // Changing filament
  extruder: setting('colours', 'part', 'Filament', filament),
  wall_filament: setting('colours', 'part', 'Filament for walls', filament),
  sparse_infill_filament: setting('colours', 'part', 'Filament for the filling', filament),
  solid_infill_filament: setting('colours', 'part', 'Filament for solid layers', filament),
  enable_prime_tower: setting('colours', 'print', 'Prime tower (cleans the nozzle between colors)', yesno),
  prime_tower_width: setting('colours', 'print', 'Width of the prime tower', mm(200, 2)),
  prime_tower_brim_width: setting('colours', 'print', 'Brim of the prime tower', mm(100, -1)),
  prime_tower_infill_gap: setting('colours', 'print', 'Space between lines in the prime tower', { kind: 'number', percent: 'only', min: 100, max: 1000 }),
  prime_tower_rib_wall: setting('colours', 'print', 'Prime tower with ribs', yesno),
  prime_tower_rib_width: setting('colours', 'print', 'Width of those ribs', mm(300)),
  prime_tower_extra_rib_length: setting('colours', 'print', 'Longer ribs by', mm(300, -300)),
  prime_tower_fillet_wall: setting('colours', 'print', 'Round corners on the prime tower', yesno),
  prime_tower_skip_points: setting('colours', 'print', 'Gaps in the prime tower wall', yesno),
  prime_tower_enable_framework: setting('colours', 'print', 'Frame inside the prime tower', yesno),
  wipe_tower_no_sparse_layers: setting('colours', 'print', 'Leave out empty layers of the prime tower', yesno),
  flush_into_infill: setting('colours', 'object', 'Clean the nozzle inside the filling', yesno),
  flush_into_objects: setting('colours', 'object', 'Clean the nozzle inside this part', yesno),
  flush_into_support: setting('colours', 'object', 'Clean the nozzle inside supports', yesno),

  // Speeds, for the printer they were made with
  outer_wall_speed: setting('speed', 'part', 'Speed of outer walls', speed),
  inner_wall_speed: setting('speed', 'part', 'Speed of inner walls', speed),
  small_perimeter_speed: setting('speed', 'part', 'Speed of small walls', { ...speedOrNone, percent: 'also' }),
  small_perimeter_threshold: setting('speed', 'part', 'Small walls are below', { kind: 'number', unit: 'mm', min: 0, max: 1000, own: true }),
  sparse_infill_speed: setting('speed', 'part', 'Speed of the filling', speed),
  internal_solid_infill_speed: setting('speed', 'part', 'Speed of solid layers inside', speed),
  top_surface_speed: setting('speed', 'part', 'Speed of the top', speed),
  gap_infill_speed: setting('speed', 'part', 'Speed of small gaps', speed),
  bridge_speed: setting('speed', 'part', 'Speed over gaps', speed),
  enable_overhang_speed: setting('speed', 'part', 'Slow down at overhangs', { kind: 'yesno', own: true }),
  overhang_1_4_speed: setting('speed', 'part', 'Speed at slight overhangs', speedOrNone),
  overhang_2_4_speed: setting('speed', 'part', 'Speed at medium overhangs', speedOrNone),
  overhang_3_4_speed: setting('speed', 'part', 'Speed at strong overhangs', speedOrNone),
  overhang_4_4_speed: setting('speed', 'part', 'Speed at very strong overhangs', speedOrNone),
  overhang_totally_speed: setting('speed', 'part', 'Speed in the air', speed),
  vertical_shell_speed: setting('speed', 'part', 'Speed of steep slopes inside', speedOrShare),
  initial_layer_speed: setting('speed', 'print', 'Speed of the first layer', speed),
  initial_layer_infill_speed: setting('speed', 'print', 'Speed of the first layer inside', speed),
  support_speed: setting('speed', 'object', 'Speed of supports', speed),
  support_interface_speed: setting('speed', 'object', 'Speed where support touches', speed),
  ironing_speed: setting('speed', 'part', 'Speed when smoothing', speed),
  support_ironing_speed: setting('speed', 'object', 'Speed when smoothing the support', speed),
  travel_speed: setting('speed', 'print', 'Speed when moving', speed),
  default_acceleration: setting('speed', 'print', 'Acceleration', push),
  outer_wall_acceleration: setting('speed', 'print', 'Acceleration of outer walls', push),
  inner_wall_acceleration: setting('speed', 'print', 'Acceleration of inner walls', push),
  top_surface_acceleration: setting('speed', 'print', 'Acceleration of the top', push),
  sparse_infill_acceleration: setting('speed', 'print', 'Acceleration of the filling', push),
  initial_layer_acceleration: setting('speed', 'print', 'Acceleration of the first layer', push),
  travel_acceleration: setting('speed', 'print', 'Acceleration when moving', push),
  initial_layer_travel_acceleration: setting('speed', 'print', 'Acceleration when moving on the first layer', push),
  travel_short_distance_acceleration: setting('speed', 'print', 'Acceleration of short moves', push),
  default_jerk: setting('speed', 'print', 'Jerk', jerk),
  outer_wall_jerk: setting('speed', 'print', 'Jerk of outer walls', jerk),
  inner_wall_jerk: setting('speed', 'print', 'Jerk of inner walls', jerk),
  infill_jerk: setting('speed', 'print', 'Jerk of the filling', jerk),
  top_surface_jerk: setting('speed', 'print', 'Jerk of the top', jerk),
  initial_layer_jerk: setting('speed', 'print', 'Jerk of the first layer', jerk),
  travel_jerk: setting('speed', 'print', 'Jerk when moving', jerk),

  // Line widths, for the nozzle they were made with
  line_width: setting('width', 'object', 'Line width', width),
  initial_layer_line_width: setting('width', 'print', 'Line width of the first layer', width),
  outer_wall_line_width: setting('width', 'part', 'Line width of outer walls', width),
  inner_wall_line_width: setting('width', 'part', 'Line width of inner walls', width),
  top_surface_line_width: setting('width', 'part', 'Line width of the top', width),
  sparse_infill_line_width: setting('width', 'part', 'Line width of the filling', width),
  internal_solid_infill_line_width: setting('width', 'part', 'Line width of solid layers inside', width),
  support_line_width: setting('width', 'object', 'Line width of supports', width),
};

/** What a file may change in a filament. Written on top of the filament's own settings, for the printer the file was made for. */
export const FILAMENT_SETTINGS: Readonly<Record<string, { label: string; unit: string; min: number; max: number }>> = {
  nozzle_temperature: { label: 'nozzle temperature', unit: '°C', min: 150, max: 450 },
  nozzle_temperature_initial_layer: { label: 'nozzle temperature on the first layer', unit: '°C', min: 150, max: 450 },
  ...Object.fromEntries([['cool_plate', 'Cool Plate'], ['supertack_plate', 'Cool Plate SuperTack'], ['eng_plate', 'Engineering Plate'], ['hot_plate', 'Smooth PEI Plate'], ['textured_plate', 'Textured PEI Plate']].flatMap(([k, n]) => [
    [`${k}_temp`, { label: `${n} temperature`, unit: '°C', min: 0, max: 150 }],
    [`${k}_temp_initial_layer`, { label: `${n} temperature on the first layer`, unit: '°C', min: 0, max: 150 }],
  ])) as Record<string, { label: string; unit: string; min: number; max: number }>,
  filament_flow_ratio: { label: 'flow', unit: '', min: 0.5, max: 1.5 },
  filament_max_volumetric_speed: { label: 'fastest flow', unit: 'mm³/s', min: 0.1, max: 100 },
  filament_retraction_length: { label: 'pull back by', unit: 'mm', min: 0, max: 10 },
  fan_min_speed: { label: 'slowest fan', unit: '%', min: 0, max: 100 },
  fan_max_speed: { label: 'fastest fan', unit: '%', min: 0, max: 100 },
  overhang_fan_speed: { label: 'fan at overhangs', unit: '%', min: 0, max: 100 },
  close_fan_the_first_x_layers: { label: 'first layers without fan', unit: '', min: 0, max: 1000 },
  slow_down_layer_time: { label: 'least time for a layer', unit: 's', min: 0, max: 1000 },
  fan_cooling_layer_time: { label: 'more fan when a layer is shorter than', unit: 's', min: 0, max: 1000 },
};

/** Code of a file's own that can be written when the user turns it on. Everything else is only shown. */
/** `post_process` is left out on purpose: it starts programs on the computer that slices, and a file from someone else must never do that. */
export const CODE_NAMES: Readonly<Record<string, string>> = {
  machine_start_gcode: 'Start-up code (before the print)',
  machine_end_gcode: 'Code after the print',
  before_layer_change_gcode: 'Code before each layer',
  layer_change_gcode: 'Code at each layer',
  time_lapse_gcode: 'Code for time-lapse pictures',
  change_filament_gcode: 'Code for changing filament',
  machine_pause_gcode: 'Code for a pause',
  wrapping_detection_gcode: 'Code that checks for filament around the nozzle',
  printing_by_object_gcode: 'Code between parts',
  template_custom_gcode: 'Code kept as a template',
};
export const FILAMENT_CODE_NAMES: Readonly<Record<string, string>> = {
  filament_start_gcode: 'Code when this filament starts',
  filament_end_gcode: 'Code when this filament ends',
};

/** The same choice under the name OrcaSlicer gives it. */
const SAME_AS: Readonly<Record<string, Readonly<Record<string, string>>>> = {
  sparse_infill_pattern: { rectilinear: 'zig-zag' },
  top_surface_pattern: { rectilinear: 'zig-zag' },
  bottom_surface_pattern: { rectilinear: 'zig-zag' },
  internal_solid_infill_pattern: { rectilinear: 'zig-zag' },
  ironing_pattern: { rectilinear: 'zig-zag' },
  support_style: { organic: 'tree_organic' },
};

const has = (o: object, k: string): boolean => Object.prototype.hasOwnProperty.call(o, k);
export const printSetting = (key: string): PrintSetting | null => (has(PRINT_SETTINGS, key) ? PRINT_SETTINGS[key]! : null);

const NUMBER = /^-?\d{1,9}(\.\d{1,12})?$/;
const maxShare = 1000;
/** What speeds are possible, where the one given is 0 or too high. */
export function speedRange(s: PrintSetting, value: PrintValue): string {
  const off = [value].flat().some((v) => { const x = parseFloat(v); return x <= 0 || x > (v.trim().endsWith('%') ? maxShare : s.max!); });
  return s.positiveSpeed && off ? `Use a speed above 0 and up to ${s.max} mm/s${s.percent ? ` or above 0% and up to ${maxShare}%` : ''}.` : '';
}
function oneValue(key: string, s: PrintSetting, raw: string): string | null {
  const v = raw.trim();
  if (s.kind === 'choice') {
    const same = SAME_AS[key];
    const w = same && has(same, v) ? same[v]! : v;
    return has(s.choices!, w) ? w : null;
  }
  if (s.kind === 'yesno') return v === '1' || v === 'true' ? '1' : v === '0' || v === 'false' ? '0' : null;
  const isShare = v.endsWith('%');
  if (isShare && !s.percent) return null;
  const n = isShare ? v.slice(0, -1).trim() : v;
  if (!NUMBER.test(n)) return null;
  const x = Number(n);
  if (s.positiveSpeed && x <= 0) return null;
  if (s.kind === 'filament') return Number.isInteger(x) && x >= 0 && x <= 64 ? String(x) : null;
  if (s.kind === 'whole' && !Number.isInteger(x)) return null;
  // A share of another setting has its own limit.
  if (isShare && s.percent === 'also') return x >= 0 && x <= maxShare ? `${n}%` : null;
  if (x < (s.min ?? -Infinity) || x > (s.max ?? Infinity)) return null;
  return s.percent === 'only' ? `${n}%` : n;
}

/** The value as it may be written, or null when this app does not carry it. Lists keep their length: one value for each kind of nozzle. */
export function allowedValue(key: string, value: PrintValue): PrintValue | null {
  const s = printSetting(key);
  if (!s) return null;
  if (!Array.isArray(value)) return oneValue(key, s, value);
  if (!value.length || value.length > 16) return null;
  const out = value.map((v) => oneValue(key, s, v));
  return out.every((v): v is string => v !== null) ? out : null;
}

/** A filament setting as it may be written, or null. */
export function allowedFilamentValue(key: string, value: PrintValue): string[] | null {
  if (!has(FILAMENT_SETTINGS, key)) return null;
  const s = FILAMENT_SETTINGS[key]!, list = Array.isArray(value) ? value : [value];
  if (!list.length || list.length > 16) return null;
  const out = list.map((v) => v.trim());
  return out.every((v) => NUMBER.test(v) && Number(v) >= s.min && Number(v) <= s.max) ? out : null;
}

/** The value in plain words: "15 %", "0.2 mm", "yes", "gyroid (wavy)". */
export function settingValueText(key: string, value: PrintValue): string {
  const s = printSetting(key);
  const list = [...new Set(Array.isArray(value) ? value : [value])];
  return list
    .map((v) => {
      if (!s) return v;
      if (s.kind === 'choice') return s.choices![v] ?? v;
      if (s.kind === 'yesno') return v === '1' ? 'yes' : 'no';
      if (v.endsWith('%')) return `${Number(v.slice(0, -1))} %`;
      const n = NUMBER.test(v) ? String(Number(v)) : v;
      return s.unit ? (s.unit === '°' ? `${n}°` : `${n} ${s.unit}`) : n;
    })
    .join(' / ');
}
