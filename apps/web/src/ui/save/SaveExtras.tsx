import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { setPartsOf, type CutterNode, type StampNode } from '@charm-studio/document';
import { useApp } from '../../state/app';
import { saveViewImage } from '../../state/actions';
import { slotOf, usePrinting } from '../../printing/printing';
import { cost, grams, paperSize, type Drawing } from './estimate';
import './print.css';

const priceKey = 'charm-studio:price-per-kg';
const densities: Record<string, number> = { PLA: 1.24, PETG: 1.27, PCTG: 1.23, TPU: 1.21 };

function Paper({ stamp, cutter, materials, card }: {
  stamp: StampNode; cutter: CutterNode; materials: string; card: boolean;
}) {
  const [drawing, setDrawing] = useState<Drawing | null | undefined>();
  useEffect(() => {
    const worker = new Worker(new URL('./outline.worker.ts', import.meta.url), { type: 'module' });
    worker.onmessage = (e: MessageEvent<Drawing>) => setDrawing(e.data);
    worker.onerror = () => setDrawing(null);
    worker.postMessage({ stamp, cutter });
    return () => worker.terminate();
  }, [stamp, cutter]);
  if (!drawing) return <p role="status">{drawing === null ? 'Could not draw this outline.' : 'Drawing your cookie…'}</p>;
  const { width, height, edge, detail } = drawing;
  const fits = card || (width <= 185 && height <= 215);
  const sheet = <div className={card ? 'cookie-card' : 'cookie-paper'}>
    <strong>{stamp.name}</strong>
    <svg aria-label="Cookie picture" role="img" {...paperSize(width, height)} overflow="visible">
      <path d={edge} fill={card ? '#f7d598' : 'none'} fillRule="evenodd" stroke="#422915" strokeWidth=".3" />
      <path d={detail} fill="#76411b" fillRule="evenodd" />
    </svg>
    <div>{width.toFixed(1)} × {height.toFixed(1)} mm</div>
    {card ? <>
      <div>{materials}</div>
      <div>Hand wash in warm water.<br />Dry fully. Keep away from the oven.</div>
      <time>{new Date().toLocaleDateString()}</time>
    </> : <>
      <svg width="52mm" height="10mm" viewBox="0 0 52 10" role="img" aria-label="Check ruler">
        <path d="M1 1V5H51V1 M11 2V5 M21 2V5 M31 2V5 M41 2V5" fill="none" stroke="black" strokeWidth=".25" />
        <text x="26" y="9" fontSize="3.5" textAnchor="middle">50 mm</text>
      </svg>
      <div>Print at 100 %, not fit to page</div>
    </>}
  </div>;
  return <>
    <div className="cookie-preview">{sheet}</div>
    {fits ? <>
      <button type="button" className="btn" onClick={() => window.print()}>Print {card ? 'care card' : 'outline'}…</button>
      {createPortal(<div className="cookie-print">{sheet}</div>, document.body)}
    </> : <p>This cookie is too large for one A4 or Letter page at full size.</p>}
  </>;
}

export function SaveExtras() {
  const project = useApp(s => s.project);
  const results = useApp(s => s.results);
  const catalog = usePrinting(s => s.catalog);
  const [price, setPrice] = useState(() => {
    try { return localStorage.getItem(priceKey) ?? ''; } catch { return ''; }
  });
  const [preview, setPreview] = useState<string>();
  const [choice, setChoice] = useState('');
  const parts = project.rootIds.map(id => project.nodes[id]!).filter(n => n.visible && n.role === 'solid');
  const pairs = parts.flatMap(cutter => {
    const stamp = cutter.kind === 'cutter' && cutter.stampId && project.nodes[cutter.stampId];
    return cutter.kind === 'cutter' && stamp && stamp.kind === 'stamp' ? [{ cutter, stamp }] : [];
  });
  const pair = pairs.find(p => p.cutter.id === choice) ?? pairs[0];
  if (!parts.some(n => n.kind === 'stamp' || n.kind === 'cutter')) return null;
  const rows = parts.map(n => {
    const slot = slotOf(project, n.id);
    const density = slot?.custom?.densityGcm3 ?? catalog?.filaments.find(f => f.id === slot?.productId)?.densityGcm3
      ?? densities[slot?.type.toUpperCase() ?? 'PLA'];
    const volume = results.get(n.id)?.volume;
    return { id: n.id, name: n.name, material: slot ? slot.name + ' · ' + (slot.colourName || slot.hex) : 'PLA estimate · colour not chosen',
      weight: volume && density ? grams(volume, density) : null };
  });
  const total = rows.reduce<number | null>((sum, r) => sum === null || r.weight === null ? null : sum + r.weight, 0);
  const cardParts = pair && new Set([pair.stamp.id, pair.cutter.id, ...setPartsOf(project, pair.stamp.id).handleIds]);
  const materials = [...new Set(rows.filter(r => cardParts?.has(r.id)).map(r => r.material))].join(', ');
  return <section className="save-extras finish-card" data-testid="save-extras">
    <h4>Filament for your set</h4>
    {[...rows, { name: 'Whole set', weight: total, material: '' }].map(({ name, weight, material }, i) => {
      const amount = weight === null ? null : cost(weight, price);
      return <div className="cookie-row" key={i}>
        <span>{name} {material && <small>{material}</small>}</span>
        <span>{weight === null ? 'Weight unavailable' : 'about ' + weight.toFixed(1) + ' g'}{amount !== null && ' · Cost ' + amount.toFixed(2)}</span>
      </div>;
    })}
    <p>These weights assume solid parts. Walls and filling can change them. Trust the number in your slicer.</p>
    <label>Price per kg (optional) <input type="number" min="0" step="any" value={price} onChange={e => {
      const value = e.target.value;
      setPrice(value);
      try { localStorage.setItem(priceKey, value); } catch { /* Still usable for this visit. */ }
    }} /></label>
    {Number(price) < 0 && <span role="status">Enter zero or a higher price.</span>}
    {pairs.length > 1 && <label>Cookie <select value={pair?.cutter.id} onChange={e => setChoice(e.target.value)}>
      {pairs.map(p => <option key={p.cutter.id} value={p.cutter.id}>{p.stamp.name}</option>)}
    </select></label>}
    <div className="cookie-tools">
      {pair && ['Care card', 'True-size paper print'].map(label =>
        <button key={label} className="btn" type="button" aria-pressed={preview === label}
          onClick={() => setPreview(preview === label ? undefined : label)}>{label}</button>)}
      <button type="button" className="btn" onClick={saveViewImage}>Save picture</button>
    </div>
    {pair && preview && <Paper key={pair.cutter.id} {...pair} materials={materials} card={preview === 'Care card'} />}
  </section>;
}
