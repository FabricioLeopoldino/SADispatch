import { stamp } from '../format.js';
import { mismatchSentence } from './OrderCheck.jsx';

export default function SignatureLine({ label, signature }) {
  if (!signature) return <p className="signature"><span className="muted">{label}: not signed yet</span></p>;
  return (
    <div className="signature signed">
      <p>{label} {signature.name} <span className="muted">· {stamp(signature.at)}</span></p>
      {signature.mismatches?.length > 0 && (
        <p className="signature-note">Signed knowing {mismatchSentence(signature.mismatches.map((m) => ({ ...m, remaining: 0 })))}: “{signature.reason}”</p>
      )}
    </div>
  );
}
