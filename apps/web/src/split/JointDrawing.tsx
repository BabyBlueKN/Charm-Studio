/** A joint cut through, drawn small: the two parts touch at the seam that is seen, and stand apart behind it. The words beside it say the same. */
export function JointDrawing() {
  return (
    <svg className="joint-drawing" viewBox="0 0 200 64" width="200" height="64" aria-hidden="true" focusable="false">
      <path className="joint-upper" d="M8 6 H192 V32 H168 L148 28 H52 L32 32 H8 Z" />
      <path className="joint-lower" d="M8 32 H32 L52 38 H148 L168 32 H192 V58 H8 Z" />
      <path className="joint-seam" d="M8 32 H32 M168 32 H192" />
    </svg>
  );
}
