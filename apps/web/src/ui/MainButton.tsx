/**
 * The main button of a start page. While the page is still working out the cookie, a click is kept and
 * carried out as soon as it is ready. A plain `disabled` button loses that click: leaving a size box
 * starts the work between pressing the mouse and letting go, and the browser then reports no click.
 */
import { useEffect, useState, type ReactNode } from 'react';

export function MainButton({ ready, waiting, plain, onPress, testId, children }: {
  /** Another button beside it is the main one for now. */
  plain?: boolean;
  /** It can be done now. */
  ready: boolean;
  /** Not yet, but the page is working on it. */
  waiting: boolean;
  onPress: () => void;
  testId: string;
  children: ReactNode;
}) {
  const [kept, setKept] = useState(false);
  useEffect(() => {
    if (!kept || (waiting && !ready)) return;
    setKept(false);
    // Not ready and nothing on the way: the page now says what is wrong.
    if (ready) onPress();
  }, [kept, ready, waiting, onPress]);
  return (
    <button type="button" className={`btn${plain ? '' : ' btn-primary'}`} disabled={!ready && !waiting} aria-disabled={!ready} data-testid={testId}
      onClick={() => (ready ? onPress() : setKept(true))}>
      {kept ? 'Getting it ready…' : children}
    </button>
  );
}
