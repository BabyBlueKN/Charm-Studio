/** The ways to make a model. Another one is a file of its own with a `Service`, and its name here. */
import { ownComputer } from './ownComputer';
import type { Service } from './types';

/** A model somebody made elsewhere: it is only brought to the same form as the others. */
export const ownFile: Service = {
  id: 'own-file', name: 'I have the model already', about: 'A GLB, OBJ or STL file made elsewhere.',
  needs: 'file', takes: [], sendsTo: [], cost: null, terms: null, steps: ['form', 'split'], why: () => Promise.resolve(null),
};
export const SERVICES: readonly Service[] = [ownComputer, ownFile];
export const serviceOf = (id: string): Service | undefined => SERVICES.find((s) => s.id === id);
