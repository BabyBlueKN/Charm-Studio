import { Cookie, ImagePlus, Type } from 'lucide-react';
import { primitiveDefs, primitiveKinds } from '@charm-studio/document';
import { addPrimitive } from '../state/actions';
import { useApp } from '../state/app';
import { PrimitiveIcon } from './icons';
import { ArtworkPalette } from './ArtworkPalette';

/** Left sidebar: quick starts for cookie sets and text, then the parametric shape library. */
export function Library() {
  return (
    <section className="panel library" aria-label="Shapes">
      <h2 className="panel-title">Create</h2>
      <div className="create-cards">
        <button type="button" className="create-card primary" data-testid="create-studio" onClick={() => useApp.setState({ studioOpen: true })}>
          <span className="cc-icon warm"><Cookie size={19} /></span>
          <span><strong>Cookie Cutter Studio</strong><small>Shapes, pictures, names and dough stamps</small></span>
        </button>
        <button type="button" className="create-card" data-testid="create-cookie-picture" onClick={() => useApp.setState({ importOpen: true })}>
          <span className="cc-icon warm"><ImagePlus size={19} /></span>
          <span><strong>Cookie cutter from a picture</strong><small>PNG, JPEG or SVG → cutter, stamp and handle</small></span>
        </button>
        <button type="button" className="create-card" data-testid="create-text" onClick={() => useApp.setState({ textEditor: { id: null } })}>
          <span className="cc-icon"><Type size={19} /></span>
          <span><strong>Text or name stamp</strong><small>3D letters or a stamp with a cutter</small></span>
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
