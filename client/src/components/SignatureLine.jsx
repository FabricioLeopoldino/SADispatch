import { stamp } from '../format.js';

export default function SignatureLine({ label, signature }) {
  return (
    <p className={`signature ${signature ? 'signed' : ''}`}>
      {signature ? <>{label} {signature.name} <span className="muted">· {stamp(signature.at)}</span></> : <span className="muted">{label}: not signed yet</span>}
    </p>
  );
}
