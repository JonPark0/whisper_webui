import { useId } from 'react';
import { Icon } from './Icon';

// Palnarium Tools "Field": a quiet label over one underline, with a hint
// wired through aria-describedby.
const Wrapper = ({ id, label, help, children }) => (
  <div className="pt-field">
    <label htmlFor={id} className="pt-label">{label}</label>
    {children}
    {help && <p id={`${id}-help`} className="pt-hint">{help}</p>}
  </div>
);

export const TextArea = ({ label, help, ...props }) => {
  const id = useId();
  return (
    <Wrapper id={id} label={label} help={help}>
      <textarea id={id} aria-describedby={help ? `${id}-help` : undefined} className="pt-input" {...props} />
    </Wrapper>
  );
};

export const SelectField = ({ label, help, options, ...props }) => {
  const id = useId();
  return (
    <Wrapper id={id} label={label} help={help}>
      <span className="pt-select">
        <select id={id} aria-describedby={help ? `${id}-help` : undefined} className="pt-input" {...props}>
          {options.map((o) => (
            <option key={o.value} value={o.value}>{o.label}</option>
          ))}
        </select>
        <Icon name="chevron" />
      </span>
    </Wrapper>
  );
};

// Sits in a pane head and gives up its width before any word does.
export const SearchField = ({ value, onChange, placeholder = 'Search', label = 'Search' }) => (
  <span className="app-search">
    <input
      type="search"
      value={value}
      onChange={(e) => onChange(e.target.value)}
      placeholder={placeholder}
      aria-label={label}
      className="pt-input"
    />
  </span>
);
