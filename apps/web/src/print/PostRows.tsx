/** The thin posts that stand beside parts of a figure (W-70e), each with a way to take it off again. */
import { HelpMark, helpLines } from '../ui/HelpMark';
import './look.css';

export function PostRows({ posts, disabled, onRemove }: { posts: readonly { key: string; name: string; /** False: it is asked for, but has no room or would not help as the part is now. */ stands: boolean }[]; disabled: boolean; onRemove: (key: string) => void }) {
  return (
    <ul className="post-rows" aria-label="Thin posts" data-testid="post-rows">
      {posts.map((p) => (
        <li key={p.key}>
          <span>{p.stands ? `Thin post beside ${p.name}` : `No place for the post beside ${p.name}`} <HelpMark what={`the thin post beside ${p.name}`} testId="post-help">{helpLines('It is as tall as the part and is printed with it, so each layer has time to cool. It follows when the part turns or changes size.', 'Throw it away after printing. Not tested in print yet.')}</HelpMark></span>
          <button type="button" className="link-btn" aria-label={`Remove the thin post beside ${p.name}`} disabled={disabled} data-testid="post-remove" onClick={() => onRemove(p.key)}>Remove</button>
        </li>
      ))}
    </ul>
  );
}
