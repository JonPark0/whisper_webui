import { createContext, useCallback, useContext, useEffect, useId, useRef, useState } from 'react';
import { Word } from './Word';

// Palnarium Tools "Sheet" on a native <dialog>: showModal() gives the focus
// trap, Escape, the inert background and focus return. A click on the veil
// (the dialog element itself, outside its content) closes it.
export const Sheet = ({ open, onClose, title, role, describedBy, children }) => {
  const ref = useRef(null);
  const titleId = useId();

  useEffect(() => {
    const dialog = ref.current;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  const onClick = (e) => {
    if (e.target !== ref.current) return;
    const r = ref.current.getBoundingClientRect();
    const inside = e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom;
    if (!inside) onClose();
  };

  return (
    <dialog
      ref={ref}
      role={role}
      className="pt-sheet"
      aria-labelledby={titleId}
      aria-describedby={describedBy}
      onCancel={(e) => { e.preventDefault(); onClose(); }}
      onClick={onClick}
    >
      {open && (
        <>
          <div className="pt-sheet__head">
            <h2 className="pt-sheet__title" id={titleId}>{title}</h2>
            <Word quiet onClick={onClose}>Close</Word>
          </div>
          <div className="pt-sheet__body">{children}</div>
        </>
      )}
    </dialog>
  );
};

const ConfirmContext = createContext(null);

// confirm({ title, body, confirmLabel }) resolves to true or false.
export const ConfirmProvider = ({ children }) => {
  const [request, setRequest] = useState(null);
  const cancelRef = useRef(null);
  const bodyId = useId();

  const confirm = useCallback(
    (options) => new Promise((resolve) => setRequest({ ...options, resolve })),
    []
  );
  // Start on Cancel so Enter can't delete by accident.
  useEffect(() => { if (request) cancelRef.current?.focus(); }, [request]);

  const close = (result) => {
    request?.resolve(result);
    setRequest(null);
  };

  return (
    <ConfirmContext.Provider value={confirm}>
      {children}
      <Sheet open={!!request} onClose={() => close(false)} title={request?.title} role="alertdialog" describedBy={bodyId}>
        <p id={bodyId} className="m-0">{request?.body}</p>
        <div className="flex items-center gap-6">
          <Word onClick={() => close(true)}>{request?.confirmLabel || 'Confirm'}</Word>
          <Word ref={cancelRef} quiet onClick={() => close(false)}>Cancel</Word>
        </div>
      </Sheet>
    </ConfirmContext.Provider>
  );
};

export const useConfirm = () => {
  const confirm = useContext(ConfirmContext);
  if (!confirm) throw new Error('useConfirm must be used inside <ConfirmProvider>');
  return confirm;
};
