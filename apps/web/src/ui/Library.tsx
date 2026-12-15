import { Cookie } from 'lucide-react';
import { primitiveDefs, primitiveKinds } from '@charm-studio/document';
import { addPrimitive } from '../state/actions';
import { PrimitiveIcon } from './icons';
import { openPage } from '../state/pages';
import { ArtworkPalette } from './ArtworkPalette';

/** Left sidebar: quick starts for cookie sets and text, then the parametric shape library. */
export function Library() {
  return (
    <section className="panel library" aria-label="Shapes">
      <h2 className="panel-title">Create</h2>
      <div className="create-cards">
        <button type="button" className="create-card primary" data-testid="create-studio" title="Make a cookie cutter, stamp and handle from a shape, a picture or a name" onClick={() => openPage('studio')}>
          <span className="cc-icon warm"><Cookie size={19} /></span>
          <span><strong>Cookie Cutter Studio</strong><small>From a shape, picture or name</small></span>
        </button>
      </div>
      <ArtworkPalette />
      <h2 className="panel-title">Basic shapes</h2>
      <div className="library-grid">
        {primitiveKinds.map((k) => (
          <button
            key={k}
            type="button"
            className="library-item"
            title={`${primitiveDefs[k].label}: ${primitiveDefs[k].description}. Click to add, or drag into the viewport.`}
            draggable
            data-testid={`add-${k}`}
            onDragStart={(e) => {
              e.dataTransfer.setData('application/x-charm-studio-primitive', k);
              e.dataTransfer.effectAllowed = 'copy';
            }}
            onClick={() => void addPrimitive(k)}
          >
            <PrimitiveIcon kind={k} />
            <span>{primitiveDefs[k].label}</span>
          </button>
        ))}
      </div>
    </section>
  );
}
