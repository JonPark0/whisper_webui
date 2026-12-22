import { Word } from './Word';

// Palnarium Tools "InlineError": a sentence where it happened. No colour; the
// word "Error" and the placement carry it.
export const InlineError = ({ children, onDismiss, className = '' }) => (
  <div className={`pt-error ${className}`} role="alert">
    <span><span className="pt-error__lead">Error — </span>{children}</span>
    {onDismiss && <Word quiet onClick={onDismiss}>Dismiss</Word>}
  </div>
);

// "file.xyz: unsupported format; other.mp3: upload failed"
export const ErrorList = ({ errors, onDismiss, className }) =>
  errors.length > 0 && <InlineError onDismiss={onDismiss} className={className}>{errors.join('; ')}</InlineError>;

// Palnarium Tools "Progress": status words over a 1px hairline.
export const Progress = ({ value, label, children }) => {
  const pct = Math.max(0, Math.min(100, Math.round(value || 0)));
  return (
    <span className="pt-status w-full">
      {children && <span className="pt-tnum">{children}</span>}
      <span className="pt-progress" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label={label}>
        <span className="pt-progress__fill" style={{ width: `${pct}%` }} />
      </span>
    </span>
  );
};
