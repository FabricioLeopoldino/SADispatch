import { useState } from 'react';

// Asks "are you sure?" on the page itself. Browser pop-ups (confirm/prompt) are answered "Cancel"
// automatically by some in-app browsers, so they are never used.
export default function ConfirmButton({ label, message, confirmLabel = 'Yes, delete', onConfirm, className = 'button danger-quiet', typeToConfirm, disabled }) {
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState('');
  if (!open) {
    return <button type="button" className={className} disabled={disabled} onClick={() => { setTyped(''); setOpen(true); }}>{label}</button>;
  }
  const ok = !typeToConfirm || typed.replace('#', '').trim() === typeToConfirm;
  return (
    <div className="confirm-box" role="alertdialog" aria-label={label}>
      <p>{message}</p>
      {typeToConfirm && (
        <label className="field"><span>Type the order number {typeToConfirm} to confirm</span>
          <input value={typed} onChange={(e) => setTyped(e.target.value)} inputMode="numeric" autoFocus /></label>
      )}
      <div className="actions">
        <button type="button" className="button danger" disabled={!ok} onClick={async () => { setOpen(false); await onConfirm(); }}>{confirmLabel}</button>
        <button type="button" className="button quiet" onClick={() => setOpen(false)}>Cancel</button>
      </div>
    </div>
  );
}
