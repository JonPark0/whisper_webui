import { useId } from 'react';

// Palnarium Tools "WordToggle": real radios with words on top.
export const WordToggle = ({ legend, options, value, onChange, disabled = false, describedBy }) => {
  const name = useId();
  return (
    <fieldset className="pt-words" disabled={disabled} aria-describedby={describedBy}>
      {legend && <legend>{legend}</legend>}
      {options.map((o) => (
        <label key={String(o.value)}>
          <input type="radio" name={name} checked={value === o.value} onChange={() => onChange(o.value)} />
          <span className="pt-link" data-label={o.label}>{o.label}</span>
        </label>
      ))}
    </fieldset>
  );
};

const ON_OFF = [{ value: true, label: 'On' }, { value: false, label: 'Off' }];

// A setting that is on or off, with a hint under it.
export const OnOff = ({ help, checked, ...props }) => {
  const id = useId();
  return (
    <div className="flex flex-col gap-1">
      <WordToggle options={ON_OFF} value={!!checked} describedBy={help ? id : undefined} {...props} />
      {help && <p id={id} className="pt-hint">{help}</p>}
    </div>
  );
};
