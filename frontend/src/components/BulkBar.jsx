import { Word } from './ui/Word';

/**
 * Select-all for the current page, plus the actions for everything selected.
 * move: { label, onClick, disabled } - Archive or Restore.
 */
export const BulkBar = ({ count, onPage, busy, onTogglePage, onClear, move, onDelete }) => {
  // onPage: { selected, total } rows on the visible page
  const all = onPage.total > 0 && onPage.selected === onPage.total;
  const some = onPage.selected > 0 && !all;
  return (
    <div className="app-bulk" role="group" aria-label="Selection" aria-busy={busy || undefined}>
      <label className="app-bulk__all pt-check">
        <input
          type="checkbox"
          checked={all}
          ref={(el) => { if (el) el.indeterminate = some; }}
          disabled={busy || onPage.total === 0}
          onChange={() => onTogglePage(!all)}
        />
        <span>Select page</span>
      </label>
      {count > 0 && (
        <>
          <span className="pt-quiet pt-tnum" aria-live="polite">{busy ? 'Working…' : `${count} selected`}</span>
          <div className="app-bulk__acts">
            <Word onClick={move.onClick} disabled={busy || move.disabled}>{move.label}</Word>
            <Word onClick={onDelete} disabled={busy}>Delete</Word>
            <Word quiet onClick={onClear} disabled={busy}>Clear</Word>
          </div>
        </>
      )}
    </div>
  );
};
