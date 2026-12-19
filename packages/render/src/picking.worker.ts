import { BufferAttribute, BufferGeometry } from 'three';
import { MeshBVH } from 'three-mesh-bvh';

self.onmessage = ({ data }: MessageEvent<{ positions: Float32Array; indices: Uint32Array }>) => {
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(data.positions, 3));
  geometry.setIndex(new BufferAttribute(data.indices, 1));
  const tree = new MeshBVH(geometry, { indirect: true });
  const serialized = MeshBVH.serialize(tree, { cloneBuffers: false });
  serialized.index = null;
  self.postMessage(serialized);
};
