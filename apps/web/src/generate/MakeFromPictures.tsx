/** The way in from a start page. */
import { Images } from 'lucide-react';
import { openPage } from '../state/pages';

export const MakeFromPictures = () => (
  <button type="button" className="btn make-from-pictures" onClick={() => openPage('generate')} data-testid="generate-open"><Images aria-hidden /> Make a 3D model from pictures</button>
);
