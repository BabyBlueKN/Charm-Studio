/** What was chosen among the hints for fewer changes and finer layers, for its Undo (W-70d): for each model, as long as the app is open. Each is offered only while it still stands. */
import { create } from 'zustand';
import type { StrategyKind } from '@charm-studio/document';
import { changeOwn, ownOf } from '../printing/ownPrint';
import { stepModel, useModel } from '../split/model';
import { BALANCED, chooseOrder, chooseSplitWay, useOrder, useSplitWay, type Order } from '../split/plates';
import type { DoneRow } from './LessChanging';
import { ORDER_NAMES, type OrderId } from './PrintOrders';

interface Done {
  /** The order before, and the one that was taken. */
  order?: { from: Order; to: OrderId };
  /** `past`: the steps of the model right after it. Another step since, and Undo would take back that one. */
  turn?: { past: readonly unknown[]; name: string; several: boolean };
  /** The profile before, and whether layers followed the shape in it. */
  fine?: { strategy: StrategyKind; follow: string | null };
}
const NONE: Done = {}, useDone = create<{ of: Readonly<Record<string, Done>> }>(() => ({ of: {} }));
const note = (subject: string, change: Done): void => useDone.setState(({ of }) => ({ of: { ...of, [subject]: { ...of[subject], ...change } } }));
const drop = (subject: string, id: keyof Done): void => useDone.setState(({ of }) => { const { [id]: _, ...rest } = of[subject] ?? NONE; return { of: { ...of, [subject]: rest } }; });

export function takeOrder(subject: string, to: OrderId, choose: (to: OrderId) => void): void {
  note(subject, { order: { from: useOrder.getState().order, to } });
  choose(to);
}
/** `turn`: lays the parts, which is one step of the model. */
export function takeTurn(subject: string, name: string, several: boolean, turn: () => void): void {
  turn();
  note(subject, { turn: { past: useModel.getState().past, name, several } });
}
/** Balanced layers, thin where a slope that shows is gentle: the switch "Layers follow the shape". */
export function takeFine(subject: string): void {
  note(subject, { fine: { strategy: useSplitWay.getState().strategy, follow: ownOf(subject).all.follow_layers ?? null } });
  chooseSplitWay({ strategy: BALANCED });
  changeOwn(subject, null, 'follow_layers', '1');
}
/** What still stands of it. `row`: the order that is chosen now. */
export function useLessDone(subject: string, row: OrderId): { changes: DoneRow[]; fine: DoneRow[] } {
  const done = useDone((s) => s.of[subject] ?? NONE), past = useModel((s) => s.past), strategy = useSplitWay((w) => w.strategy), follow = ownOf(subject).all.follow_layers, { order, turn, fine } = done;
  return {
    changes: [
      ...(order && order.to === row ? [{ id: 'order', text: `Now: ${ORDER_NAMES[order.to].toLowerCase()}.`, undo: () => { chooseOrder(order.from); drop(subject, 'order'); } }] : []),
      ...(turn && turn.past === past ? [{ id: 'turn', text: `${turn.name} ${turn.several ? 'lie' : 'lies'} another way up.`, undo: () => { stepModel('past'); drop(subject, 'turn'); } }] : []),
    ],
    fine: fine && strategy === BALANCED && follow === '1' ? [{ id: 'fine', text: 'Fine layers only on slopes that show.', undo: () => { chooseSplitWay({ strategy: fine.strategy }); changeOwn(subject, null, 'follow_layers', fine.follow); drop(subject, 'fine'); } }] : [],
  };
}
