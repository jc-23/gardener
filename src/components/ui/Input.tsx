import { useId, type InputHTMLAttributes, type ReactNode } from "react";
import { splitUnit } from "@/lib/fieldUnit";
import { CONTROL_CLASS, Field, describedBy } from "./Field";

interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  /** Marks the field optional: "(optional)" after the label. */
  optional?: boolean;
  /** Helper text below the field, linked via aria-describedby. */
  hint?: ReactNode;
  /** Error text; also sets aria-invalid. */
  error?: ReactNode;
  /** Class for the wrapper (label + field), e.g. grid placement or width. */
  wrapperClassName?: string;
  /** Unit shown grey inside the field. Default: a known unit ending the label in brackets; null turns it off. */
  unit?: string | null;
}

export function Input({ label, optional, hint, error, wrapperClassName, unit, style, className = "", id, "aria-describedby": ariaDescribedBy, type, ...props }: InputProps) {
  // No caller passes an id, so without a generated one every label pointed at
  // nothing and screen readers announced the fields unlabelled.
  const generatedId = useId();
  const inputId = id ?? generatedId;

  // Auto-set inputMode for number inputs to show numeric keyboard on mobile
  const inputMode = type === "number" && !props.inputMode
    ? (props.step && String(props.step).includes(".") ? "decimal" : "numeric")
    : props.inputMode;

  // The unit leaves the visible label but stays in the accessible name (sr-only).
  const split = label && unit !== null ? splitUnit(label) : null;
  const shownUnit = unit === undefined ? split?.unit : unit;
  const labelNode = label && shownUnit
    ? <>{split?.text ?? label}<span className="sr-only"> ({shownUnit})</span></>
    : label;

  return (
    <Field id={inputId} label={labelNode} optional={optional} hint={hint} error={error} className={wrapperClassName}>
      {/* Positioned only for the unit: else it would cover an icon a caller places over the field (search). */}
      <div className={shownUnit ? "relative" : undefined}>
        <input
          id={inputId}
          type={type}
          inputMode={inputMode}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy(inputId, hint, error, ariaDescribedBy)}
                  // An empty optional field is nothing "still missing": dialogs do not open on it (Modal initialFocus).
        data-optional={optional ? "" : undefined}
        className={`${CONTROL_CLASS} ${className}`}
          style={shownUnit ? { paddingRight: `calc(1.5rem + ${shownUnit.length}ch)`, ...style } : style}
          {...props}
        />
        {shownUnit && (
          <span data-unit aria-hidden="true" className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-sm text-gray-500 dark:text-gray-400">
            {shownUnit}
          </span>
        )}
      </div>
    </Field>
  );
}
