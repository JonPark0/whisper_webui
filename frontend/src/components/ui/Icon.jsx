// Palnarium Tools icons: 24×24 line, 1.5 stroke, butt caps, miter joins.
const PATHS = {
  play: 'M7 4.5v15l12-7.5z',
  pause: 'M8.5 5v14M15.5 5v14',
  chevron: 'm6 9 6 6 6-6',
};

export const Icon = ({ name }) => (
  <svg className="pt-icon" viewBox="0 0 24 24" aria-hidden="true">
    <path d={PATHS[name]} />
  </svg>
);
