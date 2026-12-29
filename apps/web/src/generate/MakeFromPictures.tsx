/** The way in from a start page. `short`: beside "Open a 3D file", where a row of its own would not fit. */
import { Images } from 'lucide-react';
import { openPage } from '../state/pages';

export const MakeFromPictures = ({ short = false }: { short?: boolean }) => (
  <button type="button" className="btn make-from-pictures" onClick={() => openPage('generate')} data-testid="generate-open"><Images aria-hidden /> {short ? 'Make one from pictures' : 'Make a 3D model from pictures'}</button>
);
