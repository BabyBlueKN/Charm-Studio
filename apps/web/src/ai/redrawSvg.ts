import { photoDefaults as limits } from '@charm-studio/defaults';

const namespace = 'http://www.w3.org/2000/svg';
const shapes = new Set(['path', 'rect', 'ellipse', 'circle', 'line', 'polygon', 'polyline']);
const lengths = new Set('x y cx cy r rx ry x1 x2 y1 y2 width height stroke-width stroke-miterlimit'.split(' '));
const choices = new Map([
  ['stroke-linecap', /^(butt|round|square)$/],
  ['stroke-linejoin', /^(round|bevel|miter)$/],
  ['fill-rule', /^(nonzero|evenodd)$/],
  ['clip-rule', /^(nonzero|evenodd)$/],
  ['clipPathUnits', /^(userSpaceOnUse|objectBoundingBox)$/],
  ['fill', /^(none|white|black|#000(?:000)?|#fff(?:fff)?)$/i],
  ['stroke', /^(none|white|black|#000(?:000)?|#fff(?:fff)?)$/i],
]);

function reject(): never {
  throw new Error('Claude did not return a usable line drawing. Try again.');
}

function numbers(value: string, commands = false) {
  const tokens = value.match(/[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?|./gs) ?? [];
  const values: number[] = [];
  for (const token of tokens) {
    if (/^[,\s]$/.test(token) || (commands && /^[MmZzLlHhVvCcSsQqTtAa]$/.test(token))) continue;
    const n = Number(token);
    if (!Number.isFinite(n) || Math.abs(n) > limits.coordinate) reject();
    values.push(n);
  }
  if (!values.length) reject();
  return values;
}

/** Parse in an inert XML document. Rebuild only allowed elements and attributes, never insert model markup. */
export function cleanDrawing(reply: string) {
  if (typeof reply !== 'string' || reply.length > limits.svgChars) reject();
  const start = reply.search(/<svg(?=\s|>)/);
  const end = reply.indexOf('</svg>', start);
  if (start < 0 || end < 0) reject();
  // Notes in the markup draw nothing; they are taken out, all else that opens with <! or <? is refused.
  const source = reply.slice(start, end + '</svg>'.length).replace(/<!--[\s\S]*?-->/g, '');
  if (/<[!?]|&/.test(source)) reject();
  const root = new DOMParser().parseFromString(source, 'image/svg+xml').documentElement;
  if (root.tagName !== 'svg' || (root.namespaceURI && root.namespaceURI !== namespace)) reject();
  const clips = new Set<string>(), refs = new Set<string>();
  let count = 0, visible = false;
  function copy(node: Element, depth: number, inClip: boolean, hidden: boolean): SVGElement {
    if (++count > limits.elements || depth > limits.depth || node.namespaceURI !== root.namespaceURI) reject();
    const tag = node.tagName;
    if (node !== root && !shapes.has(tag) && !['g', 'defs', 'clipPath'].includes(tag)) reject();
    if (tag === 'clipPath' && inClip) reject();
    inClip ||= tag === 'clipPath';
    hidden ||= tag === 'defs' || inClip;
    if (!hidden && shapes.has(tag)) visible = true;
    const clean = document.createElementNS(namespace, tag);
    for (const { name, value } of node.attributes) {
      if (node === root && name === 'xmlns' && value === namespace) continue;
      if (name === 'id') {
        if (!/^[a-zA-Z_][\w.-]*$/.test(value)) reject();
        if (tag !== 'clipPath') continue;
        if (clips.has(value)) reject();
        clips.add(value);
      } else if (name === 'clip-path') {
        const id = /^url\(#([a-zA-Z_][\w.-]*)\)$/.exec(value)?.[1];
        if (!id || inClip) reject();
        refs.add(id);
      } else if (name === 'transform') {
        const rest = value.replace(/(?:matrix|translate|scale|rotate|skewX|skewY)\(([^()]*)\)/g, (_, args) => {
          numbers(args);
          return '';
        });
        if (/[^\s,]/.test(rest)) reject();
      } else if (name === 'd' || name === 'points') numbers(value, name === 'd');
      else if (lengths.has(name)) {
        if (numbers(value).length !== 1) reject();
      } else if (node === root && name === 'viewBox') {
        const box = numbers(value);
        if (box.length !== 4 || box[2]! <= 0 || box[3]! <= 0) reject();
      } else if (!choices.get(name)?.test(value)) reject();
      clean.setAttribute(name, value);
    }
    for (const child of node.childNodes) {
      if (child instanceof Element) clean.append(copy(child, depth + 1, inClip, hidden));
      else if (child.nodeType !== Node.TEXT_NODE || child.textContent?.trim()) reject();
    }
    return clean;
  }
  const svg = copy(root, 0, false, false);
  if (!visible || [...refs].some(id => !clips.has(id))) reject();
  if (!svg.hasAttribute('viewBox')) {
    const w = Number(svg.getAttribute('width')), h = Number(svg.getAttribute('height'));
    if (!(w > 0 && h > 0)) reject();
    svg.setAttribute('viewBox', '0 0 ' + w + ' ' + h);
  }
  svg.setAttribute('width', String(limits.pixels));
  svg.setAttribute('height', String(limits.pixels));
  return new XMLSerializer().serializeToString(svg);
}

export async function drawingPng(reply: string): Promise<Blob> {
  const url = URL.createObjectURL(new Blob([cleanDrawing(reply)], { type: 'image/svg+xml' }));
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = limits.pixels;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = 'white';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0);
    return await new Promise<Blob>((resolve, fail) => canvas.toBlob(blob => blob ? resolve(blob) : fail(new Error('Could not make the picture.')), 'image/png'));
  } finally { URL.revokeObjectURL(url); }
}
