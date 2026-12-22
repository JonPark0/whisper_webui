import { useLayoutEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { engineLabel, useEngineInfo } from '../../hooks/useEngineInfo';
import { readTheme, saveTheme } from '../../lib/theme';
import { Sheet } from '../ui/Sheet';
import { Word, WordLink } from '../ui/Word';
import { WordToggle } from '../ui/WordToggle';
import { resetLayout } from './Workspace';

const API_BASE_URL = import.meta.env.VITE_API_URL || ''; // same origin, see services/api.js
const NAV = [
  { to: '/', label: 'Transcribe', end: true },
  { to: '/enhance', label: 'Enhance' },
  { to: '/archive', label: 'Archive' },
];
const THEMES = [
  { value: 'system', label: 'System' },
  { value: 'light', label: 'Light' },
  { value: 'dark', label: 'Dark' },
];

const Nav = () => NAV.map(({ label, ...rest }) => <WordLink key={rest.to} nav {...rest}>{label}</WordLink>);

// Palnarium Tools "Toolbar": one row at every width. The room is measured, not
// guessed: first the engine status goes (level 1), then the pages and Settings
// move into a More sheet (level 2).
export const Toolbar = () => {
  const info = useEngineInfo();
  const { pathname } = useLocation();
  const [theme, setTheme] = useState(readTheme);
  const [open, setOpen] = useState(false);
  const [level, setLevel] = useState(0);
  const barRef = useRef(null);
  const engine = [engineLabel(info), info?.enhancer_configured ? 'Gemini clean-up' : null].filter(Boolean).join(' · ');

  // Start over from the full bar when the room or the words change…
  useLayoutEffect(() => {
    let width = barRef.current.clientWidth;
    const observer = new ResizeObserver(() => {
      const next = barRef.current?.clientWidth;
      if (next && next !== width) { width = next; setLevel(0); }
    });
    observer.observe(barRef.current);
    document.fonts?.ready.then(() => setLevel(0));
    return () => observer.disconnect();
  }, []);
  useLayoutEffect(() => { setLevel(0); }, [engine]);
  // …then drop one step at a time, before paint, until it fits.
  useLayoutEffect(() => {
    const bar = barRef.current;
    if (level < 2 && bar.scrollWidth > bar.clientWidth) setLevel(level + 1);
  });
  useLayoutEffect(() => { setOpen(false); }, [pathname]);

  const chooseTheme = (value) => { setTheme(value); saveTheme(value); };

  return (
    <>
      <header ref={barRef} className="pt-toolbar">
        <span className="pt-toolbar__name">Whisper WebUI</span>
        {level < 2 && <nav aria-label="Main" className="pt-toolbar__group"><Nav /></nav>}
        <div className="pt-toolbar__end">
          {level < 1 && engine && (
            <>
              <span className="pt-quiet">{engine}</span>
              <span className="pt-sep" aria-hidden="true">|</span>
            </>
          )}
          <Word aria-haspopup="dialog" onClick={() => setOpen(true)}>{level < 2 ? 'Settings' : 'More'}</Word>
        </div>
      </header>

      <Sheet open={open} onClose={() => setOpen(false)} title={level < 2 ? 'Settings' : 'More'}>
        {level === 2 && <nav aria-label="Main" className="flex flex-col items-start gap-2"><Nav /></nav>}
        <WordToggle legend="Theme" options={THEMES} value={theme} onChange={chooseTheme} />
        <div className="flex flex-col items-start gap-1">
          <Word onClick={resetLayout}>Reset Layout</Word>
          <p className="pt-hint">Shows every pane again at its first size.</p>
        </div>
        <dl className="app-facts">
          <dt>Engine</dt><dd>{engineLabel(info) || 'Not reachable'}</dd>
          <dt>Clean-up</dt>
          <dd>{info?.enhancer_configured ? [info.enhancer, info.enhancer_model].filter(Boolean).join(' · ') : 'Not configured'}</dd>
        </dl>
        <div className="flex items-center gap-6">
          <WordLink href={`${API_BASE_URL}/docs`}>API Docs</WordLink>
          <WordLink href="https://github.com/JonPark0/whisper_webui">GitHub</WordLink>
        </div>
      </Sheet>
    </>
  );
};
