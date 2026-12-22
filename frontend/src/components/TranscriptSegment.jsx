import { forwardRef } from 'react';
import { formatClock } from '../lib/format';

const highlight = (text, query) => {
  if (!query) return text;
  const parts = text.split(new RegExp(`(${query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')})`, 'gi'));
  return parts.map((part, i) =>
    i % 2 ? <mark key={i}>{part}</mark> : part
  );
};

// One line of the transcript. A button, so Enter/Space seeks; the line being
// played sits on wash with its time in ink.
export const TranscriptSegment = forwardRef(function TranscriptSegment({ segment, active, query, onSeek }, ref) {
  return (
    <button
      ref={ref}
      type="button"
      onClick={() => onSeek(segment.start)}
      aria-current={active || undefined}
      className="app-segment"
    >
      <span className="app-segment__time">{formatClock(segment.start)}</span>
      <span className="app-segment__text">{highlight(segment.text, query)}</span>
    </button>
  );
});
