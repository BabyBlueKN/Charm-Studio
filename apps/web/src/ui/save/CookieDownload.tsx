import { useEffect, useRef, useState } from 'react';
import type { CutterNode, StampNode } from '@charm-studio/document';
import { downloadBytes, safeFileName } from '@charm-studio/io';
import { CookiePicture } from '../StartParts';
import { useApp } from '../../state/app';
import { previewStamp, regionsFor } from '../cookiePreview';

// Paint the existing two-colour preview without the cutter or viewport controls.
async function downloadCookie(svg: SVGSVGElement, name: string) {
  const { x, y, width, height } = svg.viewBox.baseVal;
  const scale = 1600 / Math.max(width, height);
  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil(width * scale);
  canvas.height = Math.ceil(height * scale);
  const ctx = canvas.getContext('2d')!;
  ctx.scale(scale, scale);
  ctx.translate(-x, -y);
  svg.querySelectorAll('path').forEach(path => {
    ctx.fillStyle = getComputedStyle(path).fill;
    ctx.fill(new Path2D(path.getAttribute('d')!), 'evenodd');
  });
  const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve));
  if (!blob) throw new Error();
  downloadBytes(new Uint8Array(await blob.arrayBuffer()), safeFileName(name + ' cookie', '.png'), 'image/png');
}

export function CookieDownload({ stamp: original, cutter }: { stamp: StampNode; cutter: CutterNode }) {
  const stamp = useApp(s => previewStamp(s.project, original));
  const [preview, setPreview] = useState<Awaited<ReturnType<typeof regionsFor>>>();
  const [failed, setFailed] = useState(false);
  const picture = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let current = true;
    setPreview(undefined);
    setFailed(false);
    void regionsFor(stamp, cutter.settings).then(result => {
      if (current && result.outline.length) setPreview(result);
      else if (current) setFailed(true);
    }, () => { if (current) setFailed(true); });
    return () => { current = false; };
  }, [stamp, cutter]);
  return <>
    <div hidden ref={picture}>
      {preview && <CookiePicture outline={preview.outline} art={[...preview.outline, ...preview.top]} cutter={false} label="Finished cookie" />}
    </div>
    <button type="button" className="btn" disabled={!preview} onClick={() => {
      setFailed(false);
      void downloadCookie(picture.current!.querySelector('svg')!, stamp.name).catch(() => setFailed(true));
    }}>Save cookie picture (PNG)</button>
    {failed && <span role="status">Could not make the cookie picture.</span>}
  </>;
}
