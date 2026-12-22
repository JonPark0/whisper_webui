import { forwardRef } from 'react';
import { Link, NavLink } from 'react-router-dom';

// Palnarium Tools "Link": every button and link is a word. data-label must
// equal the visible text; it reserves the width of the heavier hover weight.
const cls = (quiet, className) => `pt-link ${quiet ? 'pt-link--quiet' : ''} ${className}`.trim();

export const Word = forwardRef(function Word({ children, icon, quiet = false, className = '', ...props }, ref) {
  return (
    <button ref={ref} type="button" className={cls(quiet, className)} data-label={children} {...props}>
      {icon ? <span className="pt-link__row">{icon}<span>{children}</span></span> : children}
    </button>
  );
});

// to = in-app route, href = external. nav marks the current page.
export const WordLink = ({ children, to, href, nav = false, quiet = false, className = '', ...props }) => {
  const shared = { className: cls(quiet, className), 'data-label': children, ...props };
  if (href) return <a href={href} {...shared}>{children}</a>;
  const Tag = nav ? NavLink : Link;
  return <Tag to={to} {...shared}>{children}</Tag>;
};
