/** One clip, played a few times without sound; a still picture for whoever wants nothing to move, and where it cannot be played. */
import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { workspaceDefaults } from '@charm-studio/defaults';
import { useWorkspace } from '../state/workspace';
import { useShownTheme } from '../ui/theme';
import { clipOf } from './catalogue';
import './clips.css';

const calm = (): MediaQueryList => matchMedia('(prefers-reduced-motion: reduce)');
const useCalm = (): boolean => useSyncExternalStore((tell) => { const q = calm(); q.addEventListener('change', tell); return () => q.removeEventListener('change', tell); }, () => calm().matches);

/** `instead`: what is shown when there is no clip of it or clips are switched off. `onEnd`: it was played through once. */
export function ToolClip({ of, instead = null, always = false, onEnd }: { of: string; instead?: ReactNode; /** Also when they are switched off: someone asked for it. */ always?: boolean; onEnd?: () => void }) {
  const on = useWorkspace((s) => s.clips), theme = useShownTheme(), still = useCalm(), src = clipOf(of, theme), [broken, setBroken] = useState(false), video = useRef<HTMLVideoElement>(null), played = useRef(0);
  const clip = src?.clip;
  useEffect(() => { setBroken(false); played.current = 0; }, [clip]);
  // React does not write `muted` into the page, and a phone plays only a silent clip by itself.
  useEffect(() => { const v = video.current; if (!v) return; v.muted = true; void v.play().catch(() => undefined); }, [clip, still, broken]);
  if (!src || !(on || always)) return instead;
  if (still || broken) return <img className="tool-clip" src={src.still} alt="" width={480} height={300} draggable={false} data-testid={`clip-still-${of}`} />;
  return <video key={src.clip} ref={video} className="tool-clip" src={src.clip} poster={src.still} width={480} height={300} muted autoPlay playsInline disablePictureInPicture aria-hidden="true" tabIndex={-1} data-testid={`clip-${of}`}
    onError={() => setBroken(true)} onEnded={(e) => { onEnd?.(); if (++played.current >= workspaceDefaults.clips.plays) return; e.currentTarget.currentTime = 0; void e.currentTarget.play().catch(() => undefined); }} />;
}
