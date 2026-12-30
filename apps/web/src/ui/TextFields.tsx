/**
 * The words themselves in the properties panel: what they say, the font, the size and the spacing
 * (W-14). Curves, bold and the font pictures stay on the text page, one button away.
 */
import { useEffect, useRef, useState } from 'react';
import { Type } from 'lucide-react';
import { textDefaults } from '@charm-studio/defaults';
import { newId } from '@charm-studio/core';
import type { StampNode, TextNode } from '@charm-studio/document';
import { openPage } from '../state/pages';
import { clearTextError, editText, typing, useTextEdit, wordsOf } from '../state/textEdit';
import { useLengths } from '../state/units';
import { fonts, type FontEntry } from '../text/fonts';
import { HelpMark } from './HelpMark';
import { NumberField } from './NumberField';
import { plainNotes } from './plainIssues';
import { Tap } from './Tap';

/** Typing pauses this long before the letters are made. */
const PAUSE_MS = 600;

/** `more`: with the button to the text page, which the phone does not have. */
export function TextFields({ n, locked, more = true }: { n: TextNode | StampNode; locked: boolean; more?: boolean }) {
  const L = useLengths();
  const t = wordsOf(n)!;
  const busy = useTextEdit((s) => s.busy[n.id] ?? false);
  const error = useTextEdit((s) => s.error[n.id]);
  const notes = useTextEdit((s) => s.notes[n.id]);
  const page = (label: string, name = label) => (
    <button type="button" className="btn words-more" aria-label={name} disabled={locked || busy} data-testid={n.kind === 'text' ? 'text-edit' : 'stamp-edit-text'} onClick={() => openPage('text', n.id)}><Type aria-hidden /> {label}</button>
  );
  // Letters that were changed one by one are no longer what the font draws: typing would throw that away.
  if (n.kind === 'stamp' && n.artwork.design) {
    return (
      <div className="words-fields">
        <p className="readout text-quote">“{t.content}” · {t.fontName}</p>
        <p className="hint"><Tap>Click a letter to change it. <HelpMark name="Why can the words not be typed here?">These letters are separate pieces now. New words start again from the font.</HelpMark></Tap></p>
        {more && page('Change the words')}
      </div>
    );
  }
  const looks = plainNotes(notes?.of === t ? notes.list : n.kind === 'text' ? n.notes : [], { of: 'text', thickened: false })
    // The stamp has its own message about thin lines.
    .filter((x) => x.tone === 'look' && !(n.kind === 'stamp' && x.fix === 'thicken'));
  return (
    <div className="words-fields" aria-busy={busy}>
      <Words key={n.id} id={n.id} content={t.content} locked={locked} />
      <FontField id={n.id} fontId={t.fontId} fontName={t.fontName} locked={locked} />
      <NumberField label="Letter size" description="The height of a capital letter" value={t.capHeightMm} decimals={t.capHeightMm % 0.5 ? 1 : undefined} min={0.5} max={500} step={0.5} slider={[4, 40]} disabled={locked} testId="words-size" onCommit={(v) => void editText(n.id, { capHeightMm: v })} />
      <NumberField label="Spacing" description="Extra room between the letters. Below 0 they move closer." value={t.letterSpacingMm} min={-50} max={200} step={0.1} disabled={locked} testId="words-spacing" onCommit={(v) => void editText(n.id, { letterSpacingMm: v })} />
      {more && page('More…', 'More text settings')}
      <p className="hint words-state sr-only" role="status">{busy ? 'Drawing the letters…' : ''}</p>
      {error && !busy && <div className="notice issue issue-error" role="alert" data-testid="words-error"><p>{L.text(error)}</p></div>}
      {!busy && looks.map((x) => (
        <div key={x.text} className="notice issue issue-warning">
          <p>{x.text}</p>
          {x.fix === 'thicken' && !t.thicken.enabled && <button type="button" className="btn btn-small" disabled={locked} data-testid="words-thicken" onClick={() => void editText(n.id, { thicken: { ...t.thicken, enabled: true } })}>Make them thicker</button>}
        </div>
      ))}
    </div>
  );
}

function Words({ id, content, locked }: { id: string; content: string; locked: boolean }) {
  /** What is typed and not in the design yet; null when the box shows the design. */
  const [draft, setDraft] = useState<string | null>(null);
  const typed = useRef<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  /** One visit to the box is one undo step. */
  const visit = useRef('');
  const send = useRef<() => void>(() => undefined);
  send.current = () => {
    clearTimeout(timer.current);
    if (typed.current !== null) void editText(id, { content: typed.current }, visit.current);
    typed.current = null;
  };
  // Another part was chosen while typing: the words still count.
  useEffect(() => {
    const take = () => send.current();
    clearTextError(id);
    typing.add(take);
    return () => { typing.delete(take); take(); };
  }, [id]);
  // The design changed (these words arrived, or an undo): show it again, unless something newer was typed.
  useEffect(() => { if (typed.current === null) setDraft(null); }, [content]);
  const value = draft ?? content;
  return (
    <label className="stack-field words-text">
      <span className="field-label">Words</span>
      <textarea className="text-input" rows={Math.min(4, value.split('\n').length)} value={value} maxLength={textDefaults.limits.maxChars} disabled={locked} spellCheck={false} data-testid="words-content"
        onFocus={() => { visit.current = `words:${id}:${newId()}`; }}
        onChange={(e) => {
          typed.current = e.target.value;
          setDraft(e.target.value);
          clearTimeout(timer.current);
          timer.current = setTimeout(() => send.current(), PAUSE_MS);
        }}
        onBlur={() => send.current()}
        onKeyDown={(e) => {
          e.stopPropagation();
          if (e.key !== 'Escape') return;
          clearTimeout(timer.current);
          typed.current = null;
          setDraft(null);
          clearTextError(id);
          e.currentTarget.blur();
        }} />
    </label>
  );
}

function FontField({ id, fontId, fontName, locked }: { id: string; fontId: string; fontName: string; locked: boolean }) {
  const [list, setList] = useState<FontEntry[]>([]);
  useEffect(() => {
    let live = true;
    void fonts().list().then((l) => { if (live) setList(l); });
    return () => { live = false; };
  }, [fontId]);
  return (
    <label className="field">
      <span className="field-label">Font</span>
      <select value={fontId} disabled={locked} data-testid="words-font" onChange={(e) => {
        const f = list.find((x) => x.id === e.target.value);
        if (f) void editText(id, { fontId: f.id, fontName: f.name });
      }}>
        {!list.some((f) => f.id === fontId) && <option value={fontId}>{fontName}</option>}
        {list.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
      </select>
    </label>
  );
}
