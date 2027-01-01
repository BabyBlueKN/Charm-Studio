import { HelpMark } from '../HelpMark';
import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { printingDefaults } from '@charm-studio/defaults';
import { setPartsOf, type CutterNode, type StampNode } from '@charm-studio/document';
import { useApp } from '../../state/app';
import { CookieDownload } from './CookieDownload';
import { loadCatalog, savesShapesOnly, slotOf, usePrinting } from '../../printing/printing';
import { cost, grams, paperSize, type Drawing } from './estimate';
import { aboutGrams } from '../../print/costs';
import { Tap } from '../Tap';
import './print.css';

const priceKey = 'charm-studio:price-per-kg';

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
    <strong>{card ? 'Cutter and stamp care' : stamp.name}</strong>
    <svg aria-label="Cookie picture" role="img" {...paperSize(width, height)} overflow="visible">
      <path d={edge} fill={card ? '#f7d598' : 'none'} fillRule="evenodd" stroke="#422915" strokeWidth=".3" />
      <path d={detail} fill="#76411b" fillRule="evenodd" />
    </svg>
    <div>{width.toFixed(1)} × {height.toFixed(1)} mm</div>
    {card ? <>
      <div className="card-material">{materials}</div>
      <div>Hand wash in warm water. No dishwasher.<br />Dry fully before storing in a cool, dry place. Keep out of the oven and hot cars.</div>
      <div>Chill sticky dough before cutting. For fondant, dust the stamp lightly with icing sugar and lift it straight up.</div>
    </> : <>
      <svg width="50mm" height="10mm" viewBox="0 0 50 10" preserveAspectRatio="none" overflow="visible" role="img" aria-label="Check ruler">
        <rect y="4.875" width="50" height=".25" fill="black" />
        <path d="M0 1V5 M50 5V1 M10 2V5 M20 2V5 M30 2V5 M40 2V5" fill="none" stroke="black" strokeWidth=".25" />
        <text x="25" y="9" fontSize="3.5" textAnchor="middle">50 mm</text>
      </svg>
      <div>Choose A4 or Letter and print at 100%. Turn off Fit to page.<br />Check that the line measures 50 mm.</div>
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

/** `file`: what the file to save takes, with its walls, filling and brim; null while that is worked out. Left out while it cannot be saved: then the parts count as solid. */
export function SaveExtras({ file }: { file?: number | null }) {
  const project = useApp(s => s.project);
  const results = useApp(s => s.results);
  const catalog = usePrinting(s => s.catalog);
  const quality = usePrinting(s => s.exportQuality);
  useEffect(() => { void loadCatalog(); }, []);
  // The filament the export uses when none is chosen (Bambu PLA Tough+), so a first estimate shows without a choice.
  const [product, setProduct] = useState<string>(printingDefaults.cookieFilament.productId);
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
    const filament = catalog?.filaments.find(f => f.id === (slot ? slot.productId : product));
    const density = slot?.custom?.densityGcm3 ?? filament?.densityGcm3;
    const known = density !== undefined && Number.isFinite(density) && density > 0;
    const volume = results.get(n.id)?.volume;
    return { id: n.id, name: n.name, material: slot ? slot.name + ' · ' + (slot.colourName || slot.hex) : filament?.name ?? 'No filament chosen',
      missing: known ? 'Weight unavailable' : 'Filament density unknown',
      weight: volume && known ? grams(volume, density) : null };
  });
  const total = rows.reduce<number | null>((sum, r) => sum === null || r.weight === null ? null : sum + r.weight, 0);
  // One weight on the page: that of the file, as long as nobody weighs with another filament here.
  const ofFile = file !== undefined && (project.printing.filaments.length > 0 || product === printingDefaults.cookieFilament.productId);
  const whole = ofFile ? file : total, says = whole === null ? '' : 'about ' + (ofFile ? aboutGrams(whole).replace('≈ ', '') : whole.toFixed(1) + ' g');
  const cardParts = pair && new Set([pair.stamp.id, pair.cutter.id, ...setPartsOf(project, pair.stamp.id).handleIds]);
  const materials = [...new Set(rows.filter(r => cardParts?.has(r.id)).map(r => r.material))].join(', ');
  return <details className="save-extras finish-card" data-testid="save-extras">
    <summary><span>Filament, cost and care card</span><small>{says || (ofFile ? 'Working…' : 'Weight unknown')}</small></summary>
    {!project.printing.filaments.length && <label>Filament for this estimate <select value={product} onChange={e => setProduct(e.target.value)}>
      <option value="">Choose filament</option>
      {catalog?.filaments.map(f => <option key={f.id} value={f.id}>{f.name}</option>)}
    </select></label>}
    {/* A choice here never reaches the file: a person who picks the filament they have would print it with the settings of another. */}
    {!project.printing.filaments.length && !savesShapesOnly(project, quality) && <p data-testid="estimate-only"><Tap>This choice changes the weight only. The file is made for {catalog?.filaments.find(f => f.id === printingDefaults.cookieFilament.productId)?.name ?? 'Bambu PLA Tough+'}. To print with another filament, click a part in your design, open Color and choose Filament.</Tap></p>}
    {[...rows, { name: 'Whole set', weight: whole, material: '', missing: ofFile ? 'Working…' : 'Total unavailable' }].map(({ name, weight, material, missing }, i) => {
      const amount = weight === null ? null : cost(weight, price);
      return <div className="cookie-row" key={i}>
        <span>{name} {material && <small>{material}</small>}</span>
        <span>{weight === null ? missing : i === rows.length ? says : 'about ' + weight.toFixed(1) + ' g'}{amount !== null && ' · Cost ' + amount.toFixed(2)}</span>
      </div>;
    })}
    <div className="price-line"><label>Price per kg (optional) <input type="number" min="0" step="any" value={price} onChange={e => {
      const value = e.target.value;
      setPrice(value);
      try { localStorage.setItem(priceKey, value); } catch { /* Still usable for this visit. */ }
    }} /></label> <HelpMark what="the estimate">{ofFile ? 'Each part is weighed as if it were solid. The whole set is what the file takes, with its walls, its filling and all else that is in it.' : 'Estimates before slicing assume solid parts. Walls and infill can change the weight and cost.'}</HelpMark></div>
    {Number(price) < 0 && <span role="status">Enter zero or a higher price.</span>}
    {pairs.length > 1 && <label>Cookie <select value={pair?.cutter.id} onChange={e => setChoice(e.target.value)}>
      {pairs.map(p => <option key={p.cutter.id} value={p.cutter.id}>{p.stamp.name}</option>)}
    </select></label>}
    <div className="cookie-tools">
      {pair && ['Care card', 'True-size paper print'].map(label =>
        <button key={label} className="btn" type="button" aria-pressed={preview === label}
          onClick={() => setPreview(preview === label ? undefined : label)}>{label}</button>)}
      {pair && <CookieDownload key={pair.cutter.id} {...pair} />}
    </div>
    {pair && preview && <Paper key={pair.cutter.id} {...pair} materials={materials} card={preview === 'Care card'} />}
  </details>;
}
