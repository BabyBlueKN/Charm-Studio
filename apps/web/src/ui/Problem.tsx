/** One problem in plain words (W-16d), with the technical original folded under "Details". */
import type { ReactNode } from 'react';
import { CircleAlert, Info, TriangleAlert } from 'lucide-react';
import { plainMessage } from '../state/wording';

const ICON = { error: CircleAlert, warning: TriangleAlert, info: Info } as const;

export function Problem({ severity, message, children, testId }: { severity: 'info' | 'warning' | 'error'; message: string; children?: ReactNode; testId?: string }) {
  const { text, details } = plainMessage(message);
  const Icon = ICON[severity];
  return (
    <div className={`issue problem issue-${severity}`} data-testid={testId}>
      <Icon size={16} aria-hidden="true" />
      <div>
        <span>{text}</span>
        {details && <Details text={details} />}
        {children && <div className="problem-fix">{children}</div>}
      </div>
    </div>
  );
}

export function Details({ text, onToggle }: { text: string; onToggle?: (open: boolean) => void }) {
  return (
    <details className="problem-details" onToggle={(e) => onToggle?.(e.currentTarget.open)}>
      <summary>Details</summary>
      <p>{text}</p>
    </details>
  );
}
