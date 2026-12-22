import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { readPref, savePref } from '../../lib/storage';
import { Word } from '../ui/Word';

// Palnarium Tools workspace: panes in two columns divided by a hairline that
// can be dragged. Any pane folds to its head (Hide / Show); a column whose
// panes are all hidden becomes a strip of their names. At 768px and below one
// pane shows at a time behind word tabs. Sizes and hidden panes stay in the
// browser until "Reset Layout" in Settings.
const PANE_MIN = 240;
const DEFAULT_WIDTH = 400;
const RESET_EVENT = 'transcribe:reset-layout';

const readLayout = (id) => ({ width: DEFAULT_WIDTH, hidden: [], ...readPref('layout', {})[id] });

export const resetLayout = () => {
  savePref('layout', {});
  window.dispatchEvent(new Event(RESET_EVENT));
};

const useNarrow = () => {
  const [query] = useState(() => window.matchMedia('(max-width: 768px)'));
  const [narrow, setNarrow] = useState(query.matches);
  useEffect(() => {
    const onChange = () => setNarrow(query.matches);
    query.addEventListener('change', onChange);
    return () => query.removeEventListener('change', onChange);
  }, [query]);
  return narrow;
};

/** side / main: [{ id, title }] per column. initial: the pane a phone opens on. */
export const useWorkspace = (id, { side = [], main, initial }) => {
  const [layout, setLayout] = useState(() => readLayout(id));
  const [active, setActive] = useState(initial || (side[0] || main[0]).id);
  const narrow = useNarrow();

  useEffect(() => {
    const onReset = () => setLayout(readLayout(id));
    window.addEventListener(RESET_EVENT, onReset);
    return () => window.removeEventListener(RESET_EVENT, onReset);
  }, [id]);

  const change = useCallback((patch) => {
    setLayout((prev) => {
      const next = { ...prev, ...patch(prev) };
      savePref('layout', { ...readPref('layout', {}), [id]: next });
      return next;
    });
  }, [id]);

  const show = useCallback((pane) => {
    setActive(pane);
    change((prev) => ({ hidden: prev.hidden.filter((p) => p !== pane) }));
  }, [change]);
  const hide = useCallback((pane) => change((prev) => ({ hidden: [...new Set([...prev.hidden, pane])] })), [change]);
  const setWidth = useCallback((width) => change(() => ({ width })), [change]);

  return { side, main, narrow, active, setActive, width: layout.width, hidden: layout.hidden, show, hide, setWidth };
};

const WorkspaceContext = createContext(null);

const Splitter = ({ width, setWidth, boxRef }) => {
  const [dragging, setDragging] = useState(false);
  const total = () => boxRef.current?.clientWidth || 1200;
  const move = (w) => setWidth(Math.round(Math.max(PANE_MIN, Math.min(total() * 0.7, w))));

  useEffect(() => {
    if (!dragging) return undefined;
    document.documentElement.style.cursor = 'col-resize';
    return () => { document.documentElement.style.cursor = ''; };
  }, [dragging]);

  const onKeyDown = (e) => {
    const step = e.shiftKey ? 64 : 16;
    if (e.key === 'ArrowLeft') move(width - step);
    else if (e.key === 'ArrowRight') move(width + step);
    else if (e.key === 'Enter') setWidth(DEFAULT_WIDTH);
    else return;
    e.preventDefault();
  };

  return (
    <div
      className={`pt-split ${dragging ? 'is-dragging' : ''}`}
      role="separator"
      aria-orientation="vertical"
      aria-label="Resize panes"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.min(100, Math.round((width / total()) * 100))}
      tabIndex={0}
      onKeyDown={onKeyDown}
      onDoubleClick={() => setWidth(DEFAULT_WIDTH)}
      onPointerDown={(e) => { e.preventDefault(); e.currentTarget.setPointerCapture(e.pointerId); setDragging(true); }}
      onPointerMove={(e) => { if (dragging) move(e.clientX - boxRef.current.getBoundingClientRect().left); }}
      onPointerUp={() => setDragging(false)}
      onPointerCancel={() => setDragging(false)}
    />
  );
};

const Strip = ({ panes, show }) => (
  <div className="pt-strip">
    {panes.map((p) => <Word key={p.id} aria-label={`Show ${p.title}`} onClick={() => show(p.id)}>{p.title}</Word>)}
  </div>
);

/** sideContent / children: the <Pane>s of each column. foot: a bar under the side column. */
export const Workspace = ({ workspace: ws, sideContent, foot, children }) => {
  const boxRef = useRef(null);
  const { side, main, narrow, active, setActive, hidden, show, width } = ws;
  const all = useMemo(() => [...side, ...main], [side, main]);
  const folded = (panes) => !narrow && all.length > 1 && panes.length > 0 && panes.every((p) => hidden.includes(p.id));
  const sideFolded = folded(side);
  const mainFolded = folded(main);
  const sideActive = side.some((p) => p.id === active);

  let columns = 'minmax(0, 1fr)';
  if (side.length && !narrow) {
    const sideTrack = mainFolded ? 'minmax(0, 1fr)' : `min(${width}px, 70%)`;
    columns = `${sideFolded ? 'var(--row)' : sideTrack} 0 ${mainFolded ? 'var(--row)' : 'minmax(0, 1fr)'}`;
  }

  const onTabKey = (e) => {
    const delta = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
    if (!delta) return;
    const next = all[(all.findIndex((p) => p.id === active) + delta + all.length) % all.length];
    setActive(next.id);
    e.currentTarget.querySelector(`[data-pane="${next.id}"]`)?.focus();
  };

  return (
    <WorkspaceContext.Provider value={{ ...ws, count: all.length }}>
      {narrow && all.length > 1 && (
        <div className="pt-tabs" role="tablist" aria-label="Panes" onKeyDown={onTabKey}>
          {all.map((p) => (
            <Word
              key={p.id}
              role="tab"
              data-pane={p.id}
              aria-selected={p.id === active}
              aria-controls={`pane-${p.id}`}
              tabIndex={p.id === active ? 0 : -1}
              onClick={() => setActive(p.id)}
            >
              {p.title}
            </Word>
          ))}
        </div>
      )}
      <main ref={boxRef} className="app-workspace" style={{ gridTemplateColumns: columns }}>
        {side.length > 0 && (
          <div className="app-column" hidden={narrow && !sideActive}>
            {sideFolded && <Strip panes={side} show={show} />}
            <div className={sideFolded ? 'hidden' : 'contents'}>{sideContent}</div>
            {foot && !sideFolded && <div className="app-foot">{foot}</div>}
          </div>
        )}
        {side.length > 0 && !narrow && (
          sideFolded || mainFolded
            ? <div className="pt-split pointer-events-none" />
            : <Splitter width={width} setWidth={ws.setWidth} boxRef={boxRef} />
        )}
        <div className="app-column" hidden={narrow && sideActive}>
          {mainFolded && <Strip panes={main} show={show} />}
          <div className={mainFolded ? 'hidden' : 'contents'}>{children}</div>
        </div>
      </main>
    </WorkspaceContext.Provider>
  );
};

/**
 * One region of the workspace.
 * heading: replaces the title in the head. note: a quiet line there.
 * actions: words there. bar: a row under the head that doesn't scroll.
 * flush: no body padding (rows, bands). grow: flex-basis within the column.
 */
export const Pane = ({ id, title, heading, note, actions, bar, flush = false, grow, busy, children }) => {
  const { narrow, active, hidden, show, hide, count } = useContext(WorkspaceContext);
  const foldable = !narrow && count > 1;
  const isHidden = foldable && hidden.includes(id);
  const last = !isHidden && hidden.length >= count - 1;
  const toggle = () => {
    if (isHidden) show(id);
    else if (!last) hide(id);
  };
  // On a phone the tab already names the pane; keep the head only for its words.
  const showHead = !narrow || count === 1 || heading || note || actions;
  return (
    <section
      id={`pane-${id}`}
      role={narrow && count > 1 ? 'tabpanel' : undefined}
      aria-label={title}
      className={`pt-pane ${isHidden ? 'is-hidden' : ''}`}
      style={grow ? { '--grow': grow } : undefined}
      hidden={narrow && active !== id}
    >
      {showHead && (
        <div
          className="pt-pane__head"
          onDoubleClick={(e) => { if (foldable && !e.target.closest('button,a,input')) toggle(); }}
        >
          {heading || <h2 className="pt-pane__title">{title}</h2>}
          {!isHidden && note && <span className="pt-pane__note pt-tnum">{note}</span>}
          {!isHidden && actions}
          {foldable && (
            <Word quiet onClick={toggle} disabled={last} aria-expanded={!isHidden} aria-label={`${isHidden ? 'Show' : 'Hide'} ${title}`}>
              {isHidden ? 'Show' : 'Hide'}
            </Word>
          )}
        </div>
      )}
      {bar && <div className={isHidden ? 'hidden' : 'contents'}>{bar}</div>}
      <div className={`pt-pane__body ${flush ? '!p-0' : ''}`} hidden={isHidden} aria-busy={busy || undefined}>
        {children}
      </div>
    </section>
  );
};
