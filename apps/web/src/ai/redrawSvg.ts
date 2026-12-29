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
]);
/** What would change the picture if it were left out, with the values that change nothing. All else that is unknown is left out. */
const looks = new Map([
  ...['opacity', 'fill-opacity', 'stroke-opacity'].map(name => [name, /^(1(?:\.0*)?|100%)$/] as const),
  ...['mask', 'filter', 'marker', 'marker-start', 'marker-mid', 'marker-end', 'stroke-dasharray'].map(name => [name, /^none$/] as const),
  ['display', /^(inline|block)$/],
  ['visibility', /^visible$/],
  ['vector-effect', /^none$/],
  ['transform-box', /^view-box$/],
  ['paint-order', /^normal$/],
  // Drawn or not, depending on who looks at it.
  ...['systemLanguage', 'requiredExtensions'].map(name => [name, /(?!)/] as const),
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

/** What counts for a part: its own value, or that of the nearest group round it. `passed`: values that leave it to the group. */
function nearest(node: Element | null, name: string, passed = /^$/): string | undefined {
  for (let up = node; up; up = up.parentElement) {
    const value = up.getAttribute(name)?.trim().toLowerCase();
    if (value && !passed.test(value)) return value;
  }
}

/** Black, white or nothing, however it is written. Grey and color are refused: a line is either there or not. */
function ink(value: string): string {
  const v = value.trim().toLowerCase();
  if (v === 'none' || v === 'transparent') return 'none';
  if (v === 'black' || v === 'white') return v;
  const hex = /^#(?:([\da-f])([\da-f])([\da-f])|([\da-f]{2})([\da-f]{2})([\da-f]{2}))$/.exec(v);
  const rgb = /^rgb\(\s*(\d{1,3})\s*[,\s]\s*(\d{1,3})\s*[,\s]\s*(\d{1,3})\s*\)$/.exec(v);
  const parts = hex ? hex.slice(1).filter(Boolean).map(x => parseInt(x.length === 1 ? x + x : x, 16)) : rgb?.slice(1).map(Number);
  if (parts?.every(x => x <= limits.inkSpread)) return 'black';
  if (parts?.every(x => x >= 255 - limits.inkSpread && x <= 255)) return 'white';
  return reject();
}

/** Parse in an inert XML document. Rebuild only allowed elements and attributes, never insert model markup. */
export function cleanDrawing(reply: string) {
  if (typeof reply !== 'string' || reply.length > limits.svgChars) reject();
  const start = reply.search(/<svg(?=\s|>)/);
  const end = reply.indexOf('</svg>', start);
  if (start < 0 || end < 0) reject();
  // Notes in the markup draw nothing; they are taken out, all else that opens with <! or <? is refused.
  const source = reply.slice(start, end + '</svg>'.length).replace(/<!--[\s\S]*?-->/g, '');
  if (/<[!?]|&(?!(?:amp|lt|gt|quot|apos|#\d+|#x[\da-f]+);)/i.test(source)) reject();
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
    for (const { name, value: given } of node.attributes) {
      let value = given.trim();
      // The picture is made square, so the size it asks for only counts when it has no viewBox.
      if (node === root && (name === 'width' || name === 'height') && root.hasAttribute('viewBox')) continue;
      if (name === 'id') {
        if (tag !== 'clipPath') continue;
        if (!/^[a-zA-Z_][\w.-]*$/.test(value)) reject();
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
      } else if (name === 'transform-origin') {
        // Of the root it would count in points of the finished picture, which is given another size.
        if (node === root || !/^(\S+)(\s+\S+)?$/.test(value)) reject();
        for (const part of value.split(/\s+/)) if (!/^(left|right|top|bottom|center)$/.test(part)) numbers(part.replace(/(px|%)$/, ''));
      } else if (name === 'd' || name === 'points') numbers(value, name === 'd');
      else if (lengths.has(name)) {
        const unit = /(px|%)$/i.exec(value)?.[1] ?? '';
        if (numbers(value.slice(0, value.length - unit.length)).length !== 1) reject();
        if (unit !== '%') value = value.slice(0, value.length - unit.length).trim();
      } else if (node === root && name === 'viewBox') {
        const box = numbers(value);
        if (box.length !== 4 || box[2]! <= 0 || box[3]! <= 0) reject();
      } else if (name === 'fill' || name === 'stroke') {
        if (value.toLowerCase() === 'currentcolor') continue;
        value = ink(value);
      } else if (choices.has(name)) {
        if (!choices.get(name)!.test(value)) reject();
      } else {
        // Whatever acts, links or changes the look is refused; the rest draws nothing and is left out.
        if (/^on/i.test(name) || /^(style|src)$|(^|:)href$/i.test(name) || /url\(|javascript:/i.test(value) || looks.get(name)?.test(value) === false) reject();
        continue;
      }
      clean.setAttribute(name, value);
    }
    // The current color is the one round the part that is drawn, not the one where "current color" is written.
    if (shapes.has(tag)) for (const name of ['fill', 'stroke']) {
      if (nearest(node, name) === 'currentcolor') clean.setAttribute(name, ink(nearest(node, 'color', /^(inherit|currentcolor|none)$/) ?? 'black'));
    }
    for (const child of node.childNodes) {
      if (child instanceof Element && ['title', 'desc'].includes(child.tagName) && !child.childElementCount) continue;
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
