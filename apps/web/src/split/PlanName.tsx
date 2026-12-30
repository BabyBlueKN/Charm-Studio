import { setPlanItem, type PlanItem } from './model';

/** Typing stays in the field until blur. A different part, Undo or Redo replaces the draft. */
export function PlanName({ item, index, disabled, walk }: { item: PlanItem; index: number; disabled: boolean; walk?: boolean }) {
  return (
    <input key={item.id + ':' + item.name} className="plan-name" defaultValue={item.name} maxLength={80} disabled={disabled}
      aria-label={walk ? 'Name of this part' : 'Name of part ' + (index + 1)} data-testid={walk ? 'walk-name' : 'plan-name'}
      onBlur={(e) => { if (e.currentTarget.value !== item.name) setPlanItem(index, { name: e.currentTarget.value }); }}
      onKeyDown={(e) => {
        if (e.key !== 'Enter' && e.key !== 'Escape') return;
        e.preventDefault();
        e.stopPropagation();
        if (e.key === 'Escape') e.currentTarget.value = item.name;
        e.currentTarget.blur();
      }} />
  );
}
