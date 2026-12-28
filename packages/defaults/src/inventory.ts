/** Numbers of the Inventory (W-71). On their own and without imports, so that the assistant's tools can be read by Node without the app. */
export const inventoryDefaults = {
  /** A new roll of filament, g (owner, 2026-12-24: "By default, a new spool comes in will be 1KG"). */
  rollGrams: 1000,
  rollGramsRange: [1, 20_000] as const,
  /** Lighter than this, g, a weight that was read is more likely read wrong than a roll. */
  rollGramsLikely: 50,
  /** Of one filament. */
  mostRolls: 99,
  /** A filament is running low below this, g, until the person sets another number: four cookie sets in one colour (proposed by Claude, docs/design/INVENTORY.md). */
  lowGrams: 100,
} as const;
