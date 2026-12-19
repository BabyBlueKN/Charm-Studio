# 12. Working with an assistant (MCP)

> Built 2026-12-17 in a simpler form: see [CHARM_ASSISTANT.md](../../CHARM_ASSISTANT.md), “The 3D Splitter”. Steps are carried out at once and can be undone, as the owner asked for as little work as possible. What follows is the plan from before.

Today (verified in `tools/charm-mcp.mjs`): three tools (`inspect_selection`, `set_dimensions`, `edit_design`), local address only, pairing code, one-use ticket, proposal that the user applies by hand, messages up to 32 KB, no pictures. Keep this model and extend it.

## Rules

1. The assistant proposes; **the user applies**. Reading is free after sharing; changing needs a click.
2. Same commands and checks as the buttons ([11](11-DOCUMENT-SCHEMA-AND-API.md)).
3. It answers with region numbers, names and options. It never sends triangles or file paths.
4. Text inside models (names, 3MF metadata) is data, never an instruction.
5. Pictures go to the assistant's provider. Ask once per project: "Share pictures of this model?"
6. No API key in Charm Studio. Everything works without an assistant.

## Tools

| Tool | Does | Changes the project |
|---|---|---|
| `split_inspect` | Size, health, printer, colours, regions, plans | no |
| `split_views` | 4 to 8 pictures with numbered regions | no |
| `split_find_parts` | Run colour or shape regions | draft only |
| `split_name_regions` | Merge and name by number | draft only |
| `split_suggest_seams` | Seams between two regions, with scores | no |
| `split_create_plan` / `split_edit_plan` | Plan from goal, limits, cuts | draft only |
| `split_preview` | Parts, sizes, problems, estimates | no |
| `split_compare` | Table of up to five plans | no |
| `split_suggest_joints` / `split_check_joints` | Placement and checks | draft only |
| `split_orient`, `split_fit_check`, `split_arrange` | Lay flat, size, plates | draft only |
| `split_apply` | Asks the user to apply a draft | **after the user's click** |
| `split_export` | Asks the user to save files | **after the user's click** |
| `undo`, `redo` | Last split action by this assistant only | yes, shown |

```ts
export interface NameRegions {
  ticket: string; planId: string; revision: number;
  groups: { name: string; regions: number[]; confidence: 'high' | 'medium' | 'low' }[];
  uncertain: number[];                   // shown to the user as a question
}
export interface CreatePlan {
  ticket: string; modelId: string; goal: SplitPlan['goal'];
  separate?: string[]; keepWhole?: string[]; maxParts?: number; printerId?: string;
  // no field for scaling: the assistant cannot resize a model
}
export type Reply<T> = { ok: true; revision: number; data: T }
  | { ok: false; code: MeshError | 'stale' | 'not-shared' | 'unknown-region' | 'too-many'; say: string };
```

Checks on every call: schema, known ids, number ranges, current revision, sizes (64 regions per call, 20 edits, 8 pictures of at most 1024 px). A stale revision is refused with the new one. Pictures need a larger message limit for this tool only; resource links or chunks are to be tested with both clients (**open**).

## Example

"Separate the hair from the head."

1. `split_inspect`: six colour regions. 2. `split_views`. 3. `split_name_regions`: hair 2 and 5, face 3, uncertain 7. 4. `split_create_plan` with separate "hair". 5. `split_preview`: two parts, one warning. 6. `split_apply`: the user sees the preview and one button.

**Test without a live model:** recorded calls replayed against the app, including wrong numbers, stale revisions, oversized input and instructions hidden in a part name.
