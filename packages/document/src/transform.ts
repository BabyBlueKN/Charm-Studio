import { cleanNumber, eulerDegFromMat4, mat4, quatFromEulerDeg, vec3, type Mat4, type Vec3 } from '@charm-studio/core';
import type { NodeId, Project, SceneNode, Transform } from './types';

export const identityTransform = (): Transform => ({
  position: [0, 0, 0],
  rotation: [0, 0, 0],
  mirror: [false, false, false],
});

export function transformToMatrix(t: Transform): number[] {
  const s: Vec3 = [t.mirror[0] ? -1 : 1, t.mirror[1] ? -1 : 1, t.mirror[2] ? -1 : 1];
  return mat4.compose(t.position, quatFromEulerDeg(t.rotation), s);
}

/**
 * Decompose a rigid matrix (rotation, translation, optional reflection) into a Transform.
 * A reflection (det < 0) is represented by mirror flags; any single-axis flip can express it,
 * and the flip giving the simplest rotation is chosen.
 */
export function matrixToTransform(m: Mat4): Transform {
  const c0: Vec3 = [m[0]!, m[1]!, m[2]!];
  const c1: Vec3 = [m[4]!, m[5]!, m[6]!];
  const c2: Vec3 = [m[8]!, m[9]!, m[10]!];
  const det =
    c0[0] * (c1[1] * c2[2] - c1[2] * c2[1]) -
    c1[0] * (c0[1] * c2[2] - c0[2] * c2[1]) +
    c2[0] * (c0[1] * c1[2] - c0[2] * c1[1]);
  const position: Vec3 = [cleanNumber(m[12]!), cleanNumber(m[13]!), cleanNumber(m[14]!)];
  if (det >= 0) return { position, rotation: eulerDegFromMat4(m), mirror: [false, false, false] };
  // Any single-axis (or all-axis) flip expresses a reflection. Choose the one that gives the
  // simplest rotation so a plain mirror shows as "mirror Y, rotation 0" rather than an
  // equivalent but confusing "mirror X, rotation 180".
  const candidates: Array<[boolean, boolean, boolean]> = [
    [true, false, false],
    [false, true, false],
    [false, false, true],
    [true, true, true],
  ];
  let best: Transform | null = null;
  let bestScore = Infinity;
  for (const c of candidates) {
    const r = [...m];
    for (let axis = 0; axis < 3; axis++) {
      if (!c[axis]) continue;
      r[axis * 4] = -r[axis * 4]!;
      r[axis * 4 + 1] = -r[axis * 4 + 1]!;
      r[axis * 4 + 2] = -r[axis * 4 + 2]!;
    }
    const rotation = eulerDegFromMat4(r);
    const score = Math.abs(rotation[0]) + Math.abs(rotation[1]) + Math.abs(rotation[2]) + (c[0] && c[1] ? 0.5 : 0);
    if (score < bestScore - 1e-9) {
      bestScore = score;
      best = { position, rotation, mirror: [...c] };
    }
  }
  return best!;
}

/** Mirror flags can be normalised: diag(sx,sy,sz) with det>0 is a rotation. */
export function normalizeTransform(t: Transform): Transform {
  return matrixToTransform(transformToMatrix(t));
}

export function worldMatrix(project: Project, id: NodeId): number[] {
  const chain: Transform[] = [];
  let cur: NodeId | null = id;
  while (cur) {
    const n: Project['nodes'][string] | undefined = project.nodes[cur];
    if (!n) break;
    chain.push(n.transform);
    cur = n.parentId;
  }
  let m = mat4.identity();
  for (let i = chain.length - 1; i >= 0; i--) m = mat4.multiply(m, transformToMatrix(chain[i]!));
  return m;
}

/**
 * Up (world +Z, away from the plate) in a node's own frame, from its turn and mirroring and those of
 * the groups it is in. Moving a part does not change it. Unit length, float noise removed.
 */
export function localUp(nodes: Readonly<Record<NodeId, SceneNode>>, id: NodeId): Vec3 {
  const chain: Transform[] = [];
  for (let cur: NodeId | null = id; cur; ) {
    const n: SceneNode | undefined = nodes[cur];
    if (!n) break;
    chain.push(n.transform);
    cur = n.parentId;
  }
  let up: Vec3 = [0, 0, 1];
  // world = T_root · … · T_node; undo the outermost first. Translation does not turn a direction.
  for (let i = chain.length - 1; i >= 0; i--) up = mat4.transformDirection(mat4.invertRigid(transformToMatrix(chain[i]!)), up);
  const u = vec3.normalize(up);
  return [cleanNumber(u[0], 12), cleanNumber(u[1], 12), cleanNumber(u[2], 12)];
}

/** Whether a node is seen as in a mirror, by itself or by the groups it is in; twice mirrored is not. */
export function isMirrored(nodes: Readonly<Record<NodeId, SceneNode>>, id: NodeId): boolean {
  let odd = false;
  for (let n: SceneNode | undefined = nodes[id]; n; n = n.parentId ? nodes[n.parentId] : undefined) for (const m of n.transform.mirror) if (m) odd = !odd;
  return odd;
}

/** Matrix of the parent frame (identity for top-level nodes). */
export function parentWorldMatrix(project: Project, id: NodeId): number[] {
  const p = project.nodes[id]?.parentId;
  return p ? worldMatrix(project, p) : mat4.identity();
}
