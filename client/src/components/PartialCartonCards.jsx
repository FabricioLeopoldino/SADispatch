// One small card per partial carton, each asking how many units are inside.
export default function PartialCartonCards({ values, onChange }) {
  return (
    <div className="partial-cards">
      {values.map((v, i) => (
        <label key={i} className="partial-card">
          <span>Units in partial carton {i + 1}</span>
          <input inputMode="numeric" value={v} onChange={(e) => onChange(values.map((x, k) => (k === i ? e.target.value.replace(/\D/g, '') : x)))} />
        </label>
      ))}
    </div>
  );
}
