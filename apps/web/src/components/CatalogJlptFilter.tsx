import "./CatalogSearch.css";

const levels = [5, 4, 3, 2, 1];

export default function CatalogJlptFilter({
  value,
  onChange,
}: {
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <div className="catalog-jlpt">
      <span aria-hidden="true">JLPT</span>
      <select
        aria-label="Cấp độ JLPT"
        value={value}
        onChange={(event) => onChange(event.target.value)}
      >
        <option value="">Tất cả</option>
        {levels.map((level) => (
          <option key={level} value={level}>
            N{level}
          </option>
        ))}
      </select>
    </div>
  );
}
