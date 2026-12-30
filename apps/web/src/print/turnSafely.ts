/** Lays a part of a figure the way on which it can stand while it prints: all ways are looked at (export/saferWay.ts), and the best is kept with the split. */
import { saferInWorker } from '../export/client';
import { askModel, downOf, setPartsDown, useModel } from '../split/model';

/** False: no way is better than how it lies now. */
export async function turnSafely(key: string): Promise<boolean> {
  const s = useModel.getState(), down = await saferInWorker(await askModel((a) => a.plainPart(key)), [...(downOf(s, key).down ?? [0, 0, -1])]), now = useModel.getState();
  // Something else was done meanwhile.
  if (!down || now.now !== s.now || now.lay !== s.lay) return false;
  setPartsDown({ [key]: down }, true);
  return true;
}
