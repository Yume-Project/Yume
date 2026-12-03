import type { ComponentPropsWithoutRef } from "react";

type Props = Omit<ComponentPropsWithoutRef<"input">, "id" | "type"> & {
  id: string;
  label: string;
  error?: string;
  visible: boolean;
  onToggle?: () => void;
  toggleControls?: string;
  toggleLabel?: string;
};

export default function PasswordField({
  id,
  label,
  error,
  visible,
  onToggle,
  toggleControls = id,
  toggleLabel = label.toLowerCase(),
  ...inputProps
}: Props) {
  return (
    <div className="auth-field">
      <label htmlFor={id}>{label}</label>
      <div className="auth-password">
        <input
          {...inputProps}
          id={id}
          type={visible ? "text" : "password"}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${id}-error` : undefined}
        />
        {onToggle && (
          <button
            type="button"
            aria-controls={toggleControls}
            aria-label={`${visible ? "Ẩn" : "Hiện"} ${toggleLabel}`}
            onClick={onToggle}
          >
            {visible ? "Ẩn" : "Hiện"}
          </button>
        )}
      </div>
      {error && (
        <p className="auth-error" id={`${id}-error`} role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
