import { primitiveDefs, primitiveKinds } from '@webcad/document';
import { addPrimitive } from '../state/actions';
import { PrimitiveIcon } from './icons';

/** Left sidebar: parametric shape library. Click to add in free space, or drag onto the plate or a face. */
export function Library() {
  return (
    <section className="panel library" aria-label="Shapes">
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
              e.dataTransfer.setData('application/x-webcad-primitive', k);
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
