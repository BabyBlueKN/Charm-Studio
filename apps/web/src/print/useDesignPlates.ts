/** The plates of the open design, as the file would have them: as they lie in the design, or as its print order lays them anew. */
import { useEffect, useMemo, useState } from 'react';
import type { BambuCatalog } from '@charm-studio/catalog';
import { onSide, sidesOf, transformToMatrix, type Project } from '@charm-studio/document';
import type { MeshData, NodeResult } from '@charm-studio/kernel/browser';
import type { PartPlace } from '@charm-studio/bambu3mf';
import { checkProject, orderedPlaces, printedParts, slotOf, slotsOf } from '../printing/printing';
import { orderFor, usePrintOrder } from '../printing/printOrder';
import { designSubject, useOwnOf } from '../printing/ownPrint';
import { useApp } from '../state/app';
import { worldShape, type PlatePart, type PlatesShown } from './plates';

const same = (a: readonly unknown[], b: readonly unknown[] | undefined): boolean => !!b && a.every((v, i) => v === b[i]);
type Places = Awaited<ReturnType<typeof orderedPlaces>>;

/** `none`: the colour the file is made for where no filament is chosen. */
export function useDesignPlates(catalog: BambuCatalog | null, none: string | null): { shown: PlatesShown; problem: string | null; working: boolean } {
  const project = useApp((s) => s.project), results = useApp((s) => s.results), meshes = useApp((s) => s.meshes), current = useApp((s) => s.resultsProject === s.project), order = usePrintOrder((s) => s.order), changes = useOwnOf(designSubject(project));
  const own = !!orderFor(project), [laid, setLaid] = useState<{ of: readonly unknown[]; places: Places } | null>(null), of = [project, results, catalog, order, changes], fresh = same(of, laid?.of);
  useEffect(() => {
    if (!own || !catalog || !current || fresh) return;
    let gone = false;
    const soon = setTimeout(() => void orderedPlaces(project, results, catalog).catch((e: unknown): Places => ({ problem: e instanceof Error ? e.message : String(e) })).then((places) => { if (!gone) setLaid({ of, places }); }), 250);
    return () => { gone = true; clearTimeout(soon); };
  }, [own, current, fresh, ...of]); // eslint-disable-line react-hooks/exhaustive-deps
  const places = own && fresh && laid && 'places' in laid.places ? laid.places.places : null;
  const shown = useMemo(() => designPlates(project, results, meshes, catalog, places, none), [project, results, meshes, catalog, places, none]);
  return { shown, problem: own && fresh && laid && 'problem' in laid.places ? laid.places.problem : null, working: !current || (own && !fresh) };
}

export function designPlates(project: Project, results: Map<string, NodeResult>, meshes: ReadonlyMap<string, MeshData>, catalog: BambuCatalog | null, places: ReadonlyMap<string, PartPlace> | null, none: string | null): PlatesShown {
  const { geometry: g, plateOf } = checkProject(project, results, catalog);
  const part = (id: string, by: PartPlace['by']): PlatePart[] => {
    const n = project.nodes[id]!, mesh = meshes.get(results.get(id)?.meshKey ?? '');
    return mesh ? [{ id, name: n.name, shape: worldShape(mesh, transformToMatrix(n.transform)), tint: slotOf(project, id)?.hex ?? none ?? n.color, at: by }] : [];
  };
  const filaments = (ids: readonly string[]): number => new Set(ids.flatMap((id) => slotsOf(project, id)).map((s) => s?.id ?? null)).size;
  const size = { widthMm: g.widthMm, depthMm: g.depthMm };
  if (places) {
    const n = Math.max(0, ...[...places.values()].map((p) => p.plate + 1));
    return { ...size, plates: Array.from({ length: n }, (_, k) => {
      const on = [...places].filter(([, p]) => p.plate === k);
      return { key: `order ${k}`, plate: k + 1, name: `Plate ${k + 1}`, filaments: filaments(on.map(([id]) => id)), parts: on.flatMap(([id, p]) => part(id, p.by)) };
    }) };
  }
  const sides = sidesOf(project);
  return { ...size, plates: sides.flatMap((side) => {
    const printed = printedParts(onSide(project, side), results);
    return project.printing.plates.flatMap((p, k) => {
      const ids = printed.filter((q) => plateOf.get(q.id) === k).map((q) => q.id);
      // Stamps and cutters apart are two files with the same plates: an empty one of them says nothing.
      if (!ids.length && (sides.length > 1 || k)) return [];
      const name = sides.length > 1 ? `${side === 'cutters' ? 'Cutters' : 'Stamps'}${project.printing.plates.length > 1 && k ? `, ${p.name}` : ''}` : p.name;
      return [{ key: `${side} ${p.id}`, plate: k + 1, ...(project.printing.apart && { side }), name, filaments: filaments(ids), parts: ids.flatMap((id) => part(id, [-k * g.pitchMm, 0, 0])) }];
    });
  }) };
}
