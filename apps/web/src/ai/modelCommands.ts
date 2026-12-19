/**
 * 3D Editor edits for the assistant: the model proposes operations on the project's top-level parts,
 * which run through the same document commands as the editor's own tools, on a copy of the project.
 * The result is previewed in the kernel and committed to the real document as one undo step.
 *
 * Parts are m1, m2, … in the order of the project's top-level list; parts an operation adds are
 * new1, new2, … so later operations in the same edit can use them.
 */
import { aabb, type Aabb, type Vec3 } from '@charm-studio/core';
import { commands, DocumentStore, isEffectivelyLocked, primitiveDefs, profileBounds, worldMatrix, type NodeId, type PrimitiveKind, type Project } from '@charm-studio/document';
import type { Region } from '@charm-studio/contours';
import { MODEL_LIMIT_MM, MODEL_MAX_OPS, MODEL_OPS, MODEL_SHAPES, type ModelOp, type ModelOpName, type ModelShape } from './modelContract';

export type Bounds = (id: NodeId) => Aabb | undefined;
/** Makes 3D lettering: outlines at a capital height, and the text settings they came from. */
export type MakeLetters = (text: string, capMm: number) => Promise<{ regions: Region[]; spec: Parameters<typeof commands.addText>[1]['text'] }>;

const r2 = (v: number) => Math.round(v * 100) / 100;
const v3 = (v: readonly number[]) => [r2(v[0]!), r2(v[1]!), r2(v[2]!)];
const f = (v: number) => String(r2(v));
const MAX_PARTS = 60;

/** What the model sees: every top-level part with its shape, size, place and the selection. */
export function modelContext(p: Project, selection: readonly NodeId[], bounds: Bounds) {
  const parts = p.rootIds.slice(0, MAX_PARTS).map((id, i) => {
    const n = p.nodes[id]!;
    const b = bounds(id);
    return {
      ref: `m${i + 1}`, name: n.name,
      kind: n.kind === 'primitive' ? n.primitive : n.kind,
      ...(n.kind === 'primitive' ? { size: Object.fromEntries(Object.entries(n.params).map(([k, v]) => [k, r2(v)])) } : {}),
      ...(n.kind === 'text' ? { text: n.text.content, letterHeightMm: r2(n.text.capHeightMm), depthMm: r2(n.heightMm) } : {}),
      positionMm: v3(n.transform.position), rotationDeg: v3(n.transform.rotation),
      ...(b ? { boundsMm: { min: v3(b.min), max: v3(b.max) } } : {}),
      ...(n.role === 'hole' ? { hole: true } : {}), color: n.color,
      ...(selection.includes(id) ? { selected: true } : {}),
      ...(isEffectivelyLocked(p, id) ? { locked: true } : {}),
      ...(n.visible ? {} : { hidden: true }),
      ...(n.kind === 'group' ? { combined: n.op, contents: n.childIds.slice(0, 12).map((c) => inside(p, c)) } : {}),
    };
  });
  return { parts, ...(p.rootIds.length > MAX_PARTS ? { morePartsNotListed: p.rootIds.length - MAX_PARTS } : {}) };
}

/** A part inside a combined group, as it sits in the group (position relative to the group's origin). */
function inside(p: Project, id: NodeId) {
  const n = p.nodes[id]!;
  return {
    name: n.name, kind: n.kind === 'primitive' ? n.primitive : n.kind,
    ...(n.kind === 'primitive' ? { size: Object.fromEntries(Object.entries(n.params).map(([k, v]) => [k, r2(v)])) } : {}),
    positionInGroupMm: v3(n.transform.position), rotationDeg: v3(n.transform.rotation),
    ...(n.role === 'hole' ? { hole: true } : {}),
  };
}

const finite = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

/** Check a proposal's shape; refs are resolved while drafting. Throws on anything malformed. */
export function parseModelOps(input: unknown): ModelOp[] {
  if (!input || typeof input !== 'object' || !('operations' in input) || Object.keys(input).length !== 1) throw new Error('Invalid 3D edit');
  const ops = (input as { operations: unknown }).operations;
  if (!Array.isArray(ops) || !ops.length || ops.length > MODEL_MAX_OPS) throw new Error('Invalid 3D edit');
  return ops.map((raw) => {
    if (!raw || typeof raw !== 'object') throw new Error('Invalid 3D operation');
    const o = raw as Record<string, unknown>;
    if (!MODEL_OPS.includes(o.op as ModelOpName)) throw new Error(`Unknown operation ${String(o.op)}`);
    const num = (k: string, max = MODEL_LIMIT_MM) => {
      const v = o[k];
      if (v === null || v === undefined) return null;
      if (!finite(v) || Math.abs(v) > max) throw new Error(`${k} must be a number up to ${max}`);
      return v;
    };
    const str = (k: string) => (o[k] === null || o[k] === undefined ? null : typeof o[k] === 'string' ? (o[k] as string) : (() => { throw new Error(`${k} must be text`); })());
    const parts = o.parts === null || o.parts === undefined ? [] : Array.isArray(o.parts) && o.parts.every((x) => typeof x === 'string') ? [...new Set((o.parts as string[]).map((x) => x.trim()))] : (() => { throw new Error('parts must be a list of part names'); })();
    const shape = o.shape === null || o.shape === undefined ? null : Object.hasOwn(MODEL_SHAPES, o.shape as string) ? (o.shape as ModelShape) : (() => { throw new Error(`Unknown shape ${String(o.shape)}`); })();
    let size: Record<string, number> | null = null;
    if (o.size !== null && o.size !== undefined) {
      if (typeof o.size !== 'object' || Array.isArray(o.size)) throw new Error('size must be an object of numbers');
      size = {};
      for (const [k, v] of Object.entries(o.size as object)) {
        if (!finite(v) || v < 0 || v > MODEL_LIMIT_MM) throw new Error(`size ${k} must be 0 to ${MODEL_LIMIT_MM}`);
        size[k] = v;
      }
    }
    const combine = o.combine === null || o.combine === undefined ? null : ['union', 'intersect', 'subtract'].includes(o.combine as string) ? (o.combine as ModelOp['combine']) : (() => { throw new Error('combine must be union, intersect or subtract'); })();
    const op: ModelOp = {
      op: o.op as ModelOpName, parts, shape, size,
      xMm: num('xMm'), yMm: num('yMm'), zMm: num('zMm'),
      rotateXDeg: num('rotateXDeg', 360), rotateYDeg: num('rotateYDeg', 360), rotateZDeg: num('rotateZDeg', 360),
      factor: num('factor', 100), color: str('color'), combine, text: str('text'),
      letterHeightMm: num('letterHeightMm', 500), maxWidthMm: num('maxWidthMm'), depthMm: num('depthMm', 500),
    };
    const one = ['set_size', 'place'].includes(op.op), none = ['add_shape', 'add_text'].includes(op.op);
    if (none && parts.length) throw new Error(`${op.op} takes no parts`);
    if (!none && !parts.length) throw new Error(`${op.op} needs parts`);
    if (one && parts.length !== 1) throw new Error(`${op.op} needs exactly one part`);
    if (op.op === 'add_shape' && !shape) throw new Error('add_shape needs a shape');
    if (op.op === 'set_size' && (!size || !Object.keys(size).length)) throw new Error('set_size needs size');
    if (op.op === 'scale' && !(op.factor! > 0)) throw new Error('scale needs a factor above 0');
    if (op.op === 'rotate' && op.rotateXDeg === null && op.rotateYDeg === null && op.rotateZDeg === null) throw new Error('rotate needs an angle');
    if (op.op === 'color' && !/^#[0-9a-f]{6}$/i.test(op.color ?? '')) throw new Error('color needs "#rrggbb"');
    if (op.op === 'combine' && (!combine || parts.length < 2)) throw new Error('combine needs combine and two or more parts');
    if (op.op === 'add_text' && (!op.text?.trim() || op.text.length > 60)) throw new Error('add_text needs 1 to 60 characters');
    if (op.letterHeightMm !== null && op.letterHeightMm < 2) throw new Error('letterHeightMm must be at least 2');
    if (op.depthMm !== null && op.depthMm <= 0) throw new Error('depthMm must be above 0');
    if (op.maxWidthMm !== null && op.maxWidthMm <= 0) throw new Error('maxWidthMm must be above 0');
    return op;
  });
}

/** Size keys of a basic shape, checked against the document's own definition. */
function sizeFor(kind: PrimitiveKind, size: Record<string, number>) {
  const keys = primitiveDefs[kind].params.map((d) => d.key);
  for (const k of Object.keys(size)) if (!keys.includes(k)) throw new Error(`${primitiveDefs[kind].label} has no size "${k}"; use ${keys.join(', ')}`);
  return size;
}

function outlineSize(regions: readonly Region[]): [number, number] {
  const xs = regions.flatMap((r) => r.outer.map((q) => q[0])), ys = regions.flatMap((r) => r.outer.map((q) => q[1]));
  return xs.length ? [Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)] : [0, 0];
}

function outlineCentre(regions: readonly Region[]): [number, number] {
  const xs = regions.flatMap((r) => r.outer.map((q) => q[0])), ys = regions.flatMap((r) => r.outer.map((q) => q[1]));
  return xs.length ? [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2] : [0, 0];
}

/** Kernel boxes describe the original project. Rebuild changed parts in their current frame. */
function groupBounds(p: Project, before: Project, live: Bounds, id: NodeId): Aabb | undefined {
  const n = p.nodes[id]!;
  if (n === before.nodes[id]) return live(id);
  if (n.kind === 'primitive') {
    const [w, d, h] = primitiveDefs[n.primitive].size(n.params);
    return aabb.transform({ min: [-w / 2, -d / 2, 0], max: [w / 2, d / 2, h] }, worldMatrix(p, id));
  }
  if (n.kind === 'text' || n.kind === 'profile') {
    return aabb.transform(profileBounds(n.regions, n.kind === 'text' ? n.heightMm : n.height), worldMatrix(p, id));
  }
  return undefined;
}

/** Beside everything already on the plate and everything this edit placed there so far. */
function freeSpot(p: Project, bounds: Bounds, width: number, edge: { right: number }): Vec3 {
  let right = edge.right;
  for (const id of p.rootIds) { const b = bounds(id); if (b) right = Math.max(right, b.max[0]!); }
  const x = right === -Infinity ? 0 : r2(right + 5 + width / 2);
  edge.right = x + width / 2;
  return [x, 0, 0];
}

export async function draftModelEdit(store: DocumentStore, revision: number, input: unknown, bounds: Bounds, makeLetters?: MakeLetters) {
  const check = () => {
    if (store.revision !== revision) throw new Error('The model changed. Ask again.');
  };
  check();
  const before = store.project;
  const ops = parseModelOps(input);
  // Lettering is made first; the edit itself then runs in one synchronous pass.
  // A maximum width makes the letters smaller to fit: measured on real outlines, then made again.
  const letters = new Map<ModelOp, { cap: number; made: Awaited<ReturnType<MakeLetters>> }>();
  for (const o of ops) if (o.op === 'add_text') {
    if (!makeLetters) throw new Error('add_text is not available here');
    let cap = o.letterHeightMm ?? 10, made = await makeLetters(o.text!.trim(), cap);
    const width = outlineSize(made.regions)[0];
    if (o.maxWidthMm !== null && width > o.maxWidthMm) {
      cap = Math.floor(((cap * o.maxWidthMm) / width) * 100) / 100;
      if (cap < 2) throw new Error(`"${o.text!.trim()}" cannot fit in ${f(o.maxWidthMm)} mm with letters at least 2 mm high`);
      made = await makeLetters(o.text!.trim(), cap);
    }
    letters.set(o, { cap, made });
  }
  check();
  const draft = new DocumentStore(before);
  const added: NodeId[] = [];
  // Parts given a place on purpose (an explicit position, a copy's offset, a combined group): the
  // plate's tidy-up must not move them, as for parts placed by hand.
  const placed = new Set<NodeId>();
  const edge = { right: -Infinity };
  const lines: string[] = [];
  const ref = (r: string): NodeId => {
    const m = /^(m|new)(\d+)$/.exec(r);
    const id = !m ? undefined : m[1] === 'm' ? before.rootIds[Number(m[2]) - 1] : added[Number(m[2]) - 1];
    if (!id || !draft.project.nodes[id]) throw new Error(`No part ${r}`);
    if (isEffectivelyLocked(draft.project, id)) throw new Error(`${draft.project.nodes[id]!.name} is locked`);
    return id;
  };
  const name = (id: NodeId) => draft.project.nodes[id]!.name;
  const names = (ids: NodeId[]) => ids.map(name).join(', ');
  const xyz = (o: ModelOp) => [o.xMm, o.yMm, o.zMm] as const;
  for (const o of ops) {
    const ids = o.parts.map(ref);
    switch (o.op) {
      case 'add_shape': {
        const kind = o.shape!;
        const params = { ...primitiveDefs[kind].defaults, ...sizeFor(kind, o.size ?? {}) };
        const at = xyz(o).some((v) => v !== null) ? [o.xMm ?? 0, o.yMm ?? 0, o.zMm ?? 0] as Vec3 : freeSpot(draft.project, (id) => bounds(id) ?? undefined, primitiveDefs[kind].size(params)[0], edge);
        const id = commands.addPrimitive(draft, kind, { params: sizeFor(kind, o.size ?? {}), transform: { position: at, rotation: [0, 0, 0], mirror: [false, false, false] } });
        if (o.color) commands.setColor(draft, [id], o.color);
        added.push(id);
        if (xyz(o).some((v) => v !== null)) placed.add(id);
        lines.push(`Add a ${primitiveDefs[kind].label.toLowerCase()} (${primitiveDefs[kind].size(params).map(f).join(' × ')} mm) at ${at.map(f).join(', ')}`);
        break;
      }
      case 'add_text': {
        const { cap, made } = letters.get(o)!;
        const at: Vec3 = xyz(o).some((v) => v !== null) ? [o.xMm ?? 0, o.yMm ?? 0, o.zMm ?? 0] : freeSpot(draft.project, (id) => bounds(id) ?? undefined, outlineSize(made.regions)[0], edge);
        // Letters are not drawn around their origin: centre them on the point asked for (their bottom at its Z).
        const c = outlineCentre(made.regions);
        const origin: Vec3 = [r2(at[0] - c[0]), r2(at[1] - c[1]), at[2]];
        const id = commands.addText(draft, { text: made.spec, regions: made.regions, heightMm: o.depthMm ?? 3, transform: { position: origin, rotation: [0, 0, 0], mirror: [false, false, false] } });
        if (o.color) commands.setColor(draft, [id], o.color);
        added.push(id);
        if (xyz(o).some((v) => v !== null)) placed.add(id);
        const [w, h] = outlineSize(made.regions);
        lines.push(`Add the 3D text "${o.text!.trim()}" (${f(cap)} mm letters, ${f(w)} × ${f(h)} mm, ${f(o.depthMm ?? 3)} mm thick) centred at ${at.map(f).join(', ')}`);
        break;
      }
      case 'set_size': {
        const n = draft.project.nodes[ids[0]!]!;
        if (n.kind !== 'primitive') throw new Error(`${n.name} is not a basic shape; use scale`);
        commands.setParams(draft, n.id, sizeFor(n.primitive, o.size!));
        lines.push(`Set ${n.name} ${Object.entries(o.size!).map(([k, v]) => `${k} ${f(v)}`).join(', ')} mm`);
        break;
      }
      case 'scale':
        for (const id of ids) commands.resize(draft, id, [o.factor!, o.factor!, o.factor!]);
        lines.push(`Scale ${names(ids)} by ${f(o.factor!)}`);
        break;
      case 'move':
        for (const id of ids) {
          const p = draft.project.nodes[id]!.transform.position;
          commands.setTransform(draft, id, { position: [p[0] + (o.xMm ?? 0), p[1] + (o.yMm ?? 0), p[2] + (o.zMm ?? 0)] });
        }
        lines.push(`Move ${names(ids)} by ${[o.xMm ?? 0, o.yMm ?? 0, o.zMm ?? 0].map(f).join(', ')} mm`);
        break;
      case 'place': {
        const p = draft.project.nodes[ids[0]!]!.transform.position;
        const to: Vec3 = [o.xMm ?? p[0], o.yMm ?? p[1], o.zMm ?? p[2]];
        commands.setTransform(draft, ids[0]!, { position: to });
        lines.push(`Place ${name(ids[0]!)} at ${to.map(f).join(', ')}`);
        break;
      }
      case 'rotate':
        for (const id of ids) {
          const r = draft.project.nodes[id]!.transform.rotation;
          commands.setTransform(draft, id, { rotation: [o.rotateXDeg ?? r[0], o.rotateYDeg ?? r[1], o.rotateZDeg ?? r[2]] });
        }
        lines.push(`Turn ${names(ids)} to ${[o.rotateXDeg, o.rotateYDeg, o.rotateZDeg].map((v) => (v === null ? '–' : `${f(v)}°`)).join(', ')}`);
        break;
      case 'delete': {
        const gone = names(ids);
        commands.delete(draft, ids);
        lines.push(`Delete ${gone}`);
        break;
      }
      case 'duplicate': {
        const copies = commands.duplicate(draft, ids, ...(xyz(o).some((v) => v !== null) ? [[o.xMm ?? 0, o.yMm ?? 0, o.zMm ?? 0] as Vec3] : []));
        added.push(...copies);
        for (const c of copies) placed.add(c);
        lines.push(`Copy ${names(ids)}`);
        break;
      }
      case 'color':
        commands.setColor(draft, ids, o.color!);
        lines.push(`Colour ${names(ids)} ${o.color}`);
        break;
      case 'make_hole':
      case 'make_solid':
        commands.setRole(draft, ids, o.op === 'make_hole' ? 'hole' : 'solid');
        lines.push(`Make ${names(ids)} ${o.op === 'make_hole' ? 'a hole' : 'solid'}`);
        break;
      case 'combine': {
        const list = names(ids);
        if (o.combine === 'subtract') commands.setRole(draft, ids.slice(1), 'hole');
        const id = commands.group(draft, ids, (x) => groupBounds(draft.project, before, bounds, x), o.combine === 'intersect' ? 'intersect' : 'union');
        added.push(id);
        placed.add(id);
        lines.push(o.combine === 'union' ? `Join ${list}` : o.combine === 'intersect' ? `Keep only where ${list} overlap` : `Cut ${names(ids.slice(1))} out of ${name(ids[0]!)}`);
        break;
      }
    }
  }
  const after = draft.project;
  const survivors = added.filter((id) => after.nodes[id] && !after.nodes[id]!.parentId);
  const label = `Assistant: ${lines[0]}${lines.length > 1 ? ` (+${lines.length - 1})` : ''}`;
  return {
    project: after, lines, ops, target: survivors.find((id) => after.nodes[id]!.visible) ?? null,
    commit: () => {
      check();
      replaceProject(store, before, after, label);
      return { selection: survivors, placed: [...placed].filter((id) => after.nodes[id]) };
    },
  };
}

/** Make `store` (still at `before`) equal to `after` in one undo step, touching only what changed. */
export function replaceProject(store: DocumentStore, before: Project, after: Project, label: string) {
  if (store.project !== before) throw new Error('The model changed. Ask again.');
  store.transact(label, (d) => {
    const draft = d as unknown as Record<string, unknown>;
    for (const key of Object.keys(after) as (keyof Project)[]) {
      if (key === 'nodes' || key === 'modifiedAt' || after[key] === before[key]) continue;
      draft[key] = structuredClone(after[key]);
    }
    for (const id of Object.keys(before.nodes)) if (!after.nodes[id]) delete d.nodes[id];
    for (const [id, n] of Object.entries(after.nodes)) if (n !== before.nodes[id]) d.nodes[id] = structuredClone(n) as typeof d.nodes[string];
  });
}
