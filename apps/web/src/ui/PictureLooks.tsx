import { useState } from 'react';
import type { StampNode } from '@charm-studio/document';
import { docStore } from '../state/app';
import { applyLook, builtins, captureLook, readLooks, writeLooks } from '../state/presets';

const control = { minHeight: 32, fontSize: 13, minWidth: 0, width: '100%' };

export function PictureLooks({ stamp, locked }: { stamp: StampNode; locked: boolean }) {
  const [own, setOwn] = useState(readLooks);
  const [selected, select] = useState('');
  const [managing, manage] = useState(false);
  const [edit, setEdit] = useState<'Save' | 'Rename' | 'Delete'>();
  const [name, setName] = useState('');
  const [error, setError] = useState('');
  const current = own.find(p => p.name === selected);
  const all = [...builtins, ...own];
  function start(action?: typeof edit) {
    setError('');
    setName(action === 'Rename' ? selected : '');
    setEdit(action);
  }
  function attempt(fn: () => void) {
    try { fn(); start(); }
    catch (e) { setError(e instanceof Error ? e.message : String(e)); }
  }
  function save() {
    const value = name.trim();
    const next = edit === 'Save' ? [...own, captureLook(stamp, value)]
      : edit === 'Rename' ? own.map(p => p === current ? { ...p, name: value } : p)
      : own.filter(p => p !== current);
    writeLooks(next);
    setOwn(next);
    select(value);
    manage(false);
  }
  return (
    <div className="picture-looks" data-testid="picture-looks" style={{ display: 'grid', gridTemplateColumns: !edit && !managing && !selected && !own.length ? 'minmax(0, 1fr) auto' : 'minmax(0, 1fr)', gap: 6, fontSize: 13 }}>
      <label>{managing ? 'My presets' : 'Look'}
        <select style={control} disabled={(!managing && locked) || !!edit} value={selected} onChange={e => {
          if (managing) return select(e.target.value);
          const p = all.find(item => item.name === e.target.value);
          if (p) attempt(() => { applyLook(docStore, stamp.id, p); select(p.name); });
        }}>
          <option value="" disabled>{managing ? 'Choose a preset' : 'Choose a look'}</option>
          {(managing ? own : all).map(p => <option key={p.name} value={p.name}>{p.name}</option>)}
        </select>
      </label>
      {!edit ? <>
        {!managing && selected && <button type="button" className="btn" style={control} disabled={locked} onClick={() => attempt(() => applyLook(docStore, stamp.id, all.find(p => p.name === selected)!))}>Apply again</button>}
        {!managing && <button type="button" className="btn" style={control} title="Save this look as a preset in this browser." aria-description="Save this look as a preset in this browser." onClick={() => start('Save')}>Save look</button>}
        {own.length > 0 && <button type="button" className="btn" style={control} onClick={() => {
          select(managing ? '' : own[0]!.name);
          manage(!managing);
          start();
        }}>{managing ? 'Done' : 'Manage my presets'}</button>}
        {current && <div style={{ display: 'flex', gap: 4 }}>
          <button type="button" className="btn" style={control} onClick={() => start('Rename')}>Rename</button>
          <button type="button" className="btn" style={control} onClick={() => start('Delete')}>Delete</button>
        </div>}
      </> : <>
        {edit === 'Save' && <span>Save the most common depth for each kind of piece, line width, edge space and flip setting in this browser.</span>}
        {edit === 'Delete' ? <span style={{ overflowWrap: 'anywhere' }}>Delete “{selected}” from this browser?</span>
          : <label>Preset name<input style={control} maxLength={60} value={name} onChange={e => setName(e.target.value)}
            onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); attempt(save); } }} /></label>}
        <div style={{ display: 'flex', gap: 4 }}>
          <button className="btn" type="button" style={control} disabled={edit !== 'Delete' && !name.trim()} onClick={() => attempt(save)}>{edit}</button>
          <button className="btn" type="button" style={control} onClick={() => start()}>Cancel</button>
        </div>
      </>}
      {error && <span role="alert">{error}</span>}
    </div>
  );
}
