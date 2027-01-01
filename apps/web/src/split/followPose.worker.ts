/// <reference lib="webworker" />
/** Where the cuts of a split go when its model is posed (`followPose.ts`), off the screen's thread. */
import * as Comlink from 'comlink';
import { splitterDefaults } from '@charm-studio/defaults';
import type { Vec3 } from '@charm-studio/core';
import { Follow, modelPosed, type Cutting } from './followPose';
import { movesOf, type Moves } from './posedStep';
import type { CutStep } from './recipe';
import type { TriMesh } from '@charm-studio/mesh';

type Mesh = TriMesh & { source: Int32Array };

let follow: Follow | null = null;
const open = (): Follow => { if (!follow) throw new Error('No pose is known yet.'); return follow; };
const api = {
  /** `copy`: the model as it went to Edit; `now`: its corners as they are there. Null when nothing moved. */
  begin(model: Mesh, copy: { positions: Float32Array; indices: Uint32Array }, now: Float32Array): Moves | null {
    const to = modelPosed(model, copy, now), moves = movesOf(model.positions, to);
    follow = moves && new Follow(model, { positions: to, indices: model.indices }, splitterDefaults.followPose);
    return moves;
  },
  /** Null: this one cannot go along. */
  step: (step: CutStep, parts: Cutting): CutStep | null => open().step(step, parts)?.step ?? null,
  places: (at: readonly Vec3[]): Vec3[] => at.map((q) => open().place(q)),
  /** A part as it was, with its skin where it is now: to find again what was painted on it. */
  skin(m: Mesh): Mesh {
    const positions = m.positions.slice();
    for (let i = 0; i < positions.length; i += 3) positions.set(open().place([positions[i]!, positions[i + 1]!, positions[i + 2]!]), i);
    return { ...m, positions };
  },
};
export type FollowApi = typeof api;
Comlink.expose(api);
