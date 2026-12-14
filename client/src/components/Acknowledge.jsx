import { mismatchSentence } from './OrderCheck.jsx';

// Signing with a difference from the order needs a tick and a reason; both are kept with the signature.
export const EMPTY_ACK = { confirmed: false, reason: '' };
export const ackReady = (ack) => ack.confirmed && ack.reason.trim().length >= 3;

export default function Acknowledge({ rows, value, onChange }) {
  return (
    <fieldset className="acknowledge">
      <legend>This does not match the order</legend>
      <label className="check-field">
        <input type="checkbox" checked={value.confirmed} onChange={(e) => onChange({ ...value, confirmed: e.target.checked })} />
        <span>I know there {mismatchSentence(rows).startsWith('1 unit') ? 'is' : 'are'} {mismatchSentence(rows)} and I am sending it anyway</span>
      </label>
      <label className="field">
        <span>Why? This is saved with your signature</span>
        <textarea rows={2} maxLength={500} value={value.reason} onChange={(e) => onChange({ ...value, reason: e.target.value })}
          placeholder="For example: only 19 cartons in stock, the rest goes next week" />
      </label>
    </fieldset>
  );
}
