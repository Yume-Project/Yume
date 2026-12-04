import "./CatalogQualityFilter.css";

export default function CatalogQualityFilter<Value extends string>({
  value,
  options,
  labels,
  allLabel,
  onChange,
}: {
  value?: Value;
  options: readonly Value[];
  labels: Record<Value, string>;
  allLabel: string;
  onChange: (value: Value | undefined) => void;
}) {
  return (
    <label className="catalog-quality-filter">
      Chất lượng dữ liệu
      <select
        value={value ?? ""}
        onChange={(event) => {
          const next = event.currentTarget.value;
          onChange(options.find((option) => option === next));
        }}
      >
        <option value="">{allLabel}</option>
        {options.map((option) => (
          <option key={option} value={option}>
            {labels[option]}
          </option>
        ))}
      </select>
    </label>
  );
}
