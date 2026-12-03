import type { FormEventHandler, ReactNode, Ref } from "react";
import "./CatalogSearch.css";

export default function CatalogSearch({
  inputRef,
  label,
  placeholder,
  value,
  maxLength,
  onChange,
  onClear,
  onSubmit,
  submitLabel = "Tìm kiếm",
  submitting = false,
  filter,
}: {
  inputRef?: Ref<HTMLInputElement>;
  label: string;
  placeholder: string;
  value: string;
  maxLength?: number;
  onChange: (value: string) => void;
  onClear?: () => void;
  onSubmit: FormEventHandler<HTMLFormElement>;
  submitLabel?: string;
  submitting?: boolean;
  filter?: ReactNode;
}) {
  return (
    <form
      className="catalog-search"
      data-filter={Boolean(filter)}
      role="search"
      onSubmit={onSubmit}
    >
      <div className="catalog-search-field">
        <span className="catalog-search-icon" aria-hidden="true" />
        <input
          ref={inputRef}
          type="search"
          aria-label={label}
          placeholder={placeholder}
          value={value}
          maxLength={maxLength}
          autoComplete="off"
          onChange={(event) => onChange(event.target.value)}
        />
        {onClear && (
          <button type="button" aria-label="Xóa tìm kiếm" onClick={onClear}>
            ×
          </button>
        )}
      </div>
      {filter}
      <button
        type="submit"
        className="catalog-search-submit"
        disabled={submitting}
      >
        {submitLabel}
      </button>
    </form>
  );
}
