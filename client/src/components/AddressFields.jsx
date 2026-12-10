// Delivery address typed by the manager. Shopify is never asked for addresses (protected customer data).
export const EMPTY_ADDRESS = { company: '', address1: '', address2: '', city: '', province: '', zip: '' };

export function hasAddress(a) {
  return Boolean(a && (a.address1 || a.city));
}

export default function AddressFields({ value, onChange }) {
  const set = (key) => (e) => onChange({ ...value, [key]: e.target.value });
  return (
    <fieldset className="address-fields">
      <legend>Deliver to</legend>
      <label className="field">
        <span>Deliver to — company / attention</span>
        <input value={value.company ?? ''} onChange={set('company')} placeholder="STYLERUNNER DC" />
      </label>
      <label className="field">
        <span>Street address</span>
        <input value={value.address1 ?? ''} onChange={set('address1')} autoComplete="off" />
      </label>
      <label className="field">
        <span>Address line 2</span>
        <input value={value.address2 ?? ''} onChange={set('address2')} placeholder="Entrance, unit, warehouse" />
      </label>
      <div className="grid-3">
        <label className="field">
          <span>Suburb</span>
          <input value={value.city ?? ''} onChange={set('city')} />
        </label>
        <label className="field">
          <span>State</span>
          <input value={value.province ?? ''} onChange={set('province')} placeholder="VIC" maxLength={20} />
        </label>
        <label className="field">
          <span>Postcode</span>
          <input value={value.zip ?? ''} onChange={set('zip')} inputMode="numeric" maxLength={12} />
        </label>
      </div>
    </fieldset>
  );
}
