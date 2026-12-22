import { Word } from './Word';

// Numbered pages as words: "1 2 3 … 10", the current one underlined.
const pagesToShow = (page, pageCount) => {
  if (pageCount <= 7) return Array.from({ length: pageCount }, (_, i) => i + 1);
  const set = new Set([1, pageCount, page - 1, page, page + 1]);
  const pages = [...set].filter((p) => p >= 1 && p <= pageCount).sort((a, b) => a - b);
  const out = [];
  pages.forEach((p, i) => {
    if (i && p - pages[i - 1] > 1) out.push('…');
    out.push(p);
  });
  return out;
};

export const Pagination = ({ page, pageCount, onChange }) => {
  if (pageCount <= 1) return null;
  return (
    <nav aria-label="Pagination" className="pt-caption pt-tnum flex flex-wrap items-center gap-x-4 px-4 py-3">
      {pagesToShow(page, pageCount).map((p, i) =>
        p === '…' ? (
          <span key={`gap-${i}`} className="pt-quiet" aria-hidden="true">…</span>
        ) : (
          <Word key={p} onClick={() => onChange(p)} aria-label={`Page ${p}`} aria-current={p === page ? 'page' : undefined}>
            {p}
          </Word>
        )
      )}
    </nav>
  );
};
