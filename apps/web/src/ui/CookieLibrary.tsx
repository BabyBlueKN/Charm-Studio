/**
 * Cookie shape library in the Add panel: ready-made cookie designs by group, with search. Click a
 * shape to make a new cookie set from it (the picture import preview opens with the shape, where
 * size, cutter and handle are chosen); drag it onto a stamp in the 3D or 2D view to add it there as
 * raised pieces.
 */
import { useMemo, useState } from 'react';
import { Search } from 'lucide-react';
import { contourDefaults } from '@charm-studio/defaults';
import { toast } from '../state/app';
import { artDrag, setArtDrag } from '../state/artDrag';
import { ART_LIBRARY_MIME, findShapes, libraryFile, libraryGroups, libraryShapes, libraryUrl, loadedLoops, loadLoops, type LibraryShape } from '../state/cookieLibrary';
import { artItem, clickToCarry } from '../state/carry';
import { openImport } from '../state/pages';
import { useSimple } from '../state/uiMode';

/** Search and groups appear in simple mode once there is something to search through. */
const FEW_SHAPES = 8;

/** Open the import preview with a library shape, ready to become a cookie set. */
export async function newSetFromLibrary(s: LibraryShape): Promise<void> {
  try {
    openImport({ file: await libraryFile(s.id), name: s.name, longestMm: contourDefaults.targetLongestMm });
  } catch (e) {
    toast(e instanceof Error ? e.message : String(e), 'error');
  }
}

export function CookieLibrary({ onPicked }: { onPicked?: () => void } = {}) {
  const [query, setQuery] = useState('');
  const [group, setGroup] = useState<string | null>(null);
  const simple = useSimple();
  const few = simple && libraryShapes.length <= FEW_SHAPES;
  const shapes = useMemo(() => findShapes(query, group), [query, group]);
  if (!libraryGroups.length) return null;
  const present = new Set(findShapes(query, null).map((s) => s.group));
  return (
    <div className="cookie-library" data-testid="cookie-library">
      <h2 className="panel-title" title="Ready-made cookie designs: click one for a new cookie, or put it on a stamp">{simple ? 'New cookie' : 'Cookie library'}</h2>
      {!few && <><label className="library-search">
        <Search size={13} aria-hidden />
        <input type="search" className="text-input" value={query} placeholder="Search shapes" aria-label="Search the cookie library" data-testid="library-search"
          onChange={(e) => setQuery(e.target.value)} />
      </label>
      <div className="library-groups" role="radiogroup" aria-label="Library group">
        {[{ id: null, name: 'All' }, ...libraryGroups].filter((g) => g.id === null || present.has(g.id)).map((g) => (
          <button key={g.id ?? 'all'} type="button" role="radio" aria-checked={group === g.id} className={`chip${group === g.id ? ' on' : ''}`}
            data-testid={`library-group-${g.id ?? 'all'}`} onClick={() => setGroup(g.id)}>
            {g.name}
          </button>
        ))}
      </div></>}
      {shapes.length ? (
        <div className="library-grid library-shapes" data-testid="library-shapes">
          {shapes.map((s) => (
            <button key={s.id} type="button" className="library-item library-shape" draggable data-testid={`library-${s.id}`}
              title={simple ? `Click to make a ${s.name.toLowerCase()} cookie, or drag it onto a stamp` : `${s.name}: click to pick it up, or drag it to where it should go`} aria-label={`${s.name} cookie`}
              onPointerEnter={() => void loadLoops(s.id)}
              onDragStart={(e) => {
                e.dataTransfer.setData(ART_LIBRARY_MIME, s.id);
                e.dataTransfer.effectAllowed = 'copy';
                const drag = { label: s.name, outlines: loadedLoops(s.id) ?? [] };
                setArtDrag(drag);
                if (!drag.outlines.length) void loadLoops(s.id).then((outlines) => { if (artDrag() === drag) setArtDrag({ ...drag, outlines }); });
              }}
              onDragEnd={() => { setArtDrag(null); onPicked?.(); }}
              onClick={(e) => simple ? (void newSetFromLibrary(s), onPicked?.()) : clickToCarry(e, artItem({ kind: 'library', id: s.id }, s.name, { text: 'New cookie set instead', run: () => void newSetFromLibrary(s) }), () => { void newSetFromLibrary(s); onPicked?.(); })}>
              <img src={libraryUrl(s.id)} alt="" loading="lazy" draggable={false} />
              <span>{s.name}</span>
            </button>
          ))}
        </div>
      ) : (
        <p className="hint" data-testid="library-empty">No shapes match "{query}".</p>
      )}
    </div>
  );
}
