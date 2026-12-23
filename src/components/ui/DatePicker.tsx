import { useEffect, useId, useRef, useState, type ChangeEvent, type FocusEvent, type InputHTMLAttributes, type KeyboardEvent, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { CalendarDays } from "lucide-react";
import { useFormat } from "@/hooks/useFormat";
import { cn } from "@/lib/cn";
import { editText, isCompleteDateInput, parseDateInput } from "@/lib/dateInput";
import { CONTROL_CLASS, Field, describedBy } from "./Field";

interface DatePickerProps extends Omit<InputHTMLAttributes<HTMLInputElement>, "type" | "value"> {
  label?: string;
  /** Marks the field optional: "(optional)" after the label. */
  optional?: boolean;
  hint?: ReactNode;
  error?: ReactNode;
  wrapperClassName?: string;
  /** ISO yyyy-MM-dd, or "" for no date. */
  value: string;
  /** Visible format: "date" (default, "9. Oktober 2026") or "dayMonth" for dates that recur every year. */
  display?: "date" | "dayMonth";
  /** The year of a date typed without one while the field is empty, e.g. the season planned. Default: this year. */
  defaultYear?: number;
  /** ISO day this date comes after: typed without a year, it is the first such day after it. */
  after?: string;
}

/** Opens the native calendar; showPicker() throws outside a user gesture or in some iframes. */
function openPicker(el: HTMLInputElement) {
  try {
    if (el.showPicker) el.showPicker();
    else el.click();
  } catch {
    el.click();
  }
}

/** The callers read `e.target.value` (ISO, "" for none), as with the native date input before. */
function changeEvent(value: string): ChangeEvent<HTMLInputElement> {
  const target = { value } as HTMLInputElement;
  return { target, currentTarget: target } as ChangeEvent<HTMLInputElement>;
}

/**
 * Date field: type the date or pick it. Without focus it shows the date in the app language ("5. Oktober 2026");
 * with focus the numbers ("05.10.2026"), all selected, to type over: "5.10.", "5.10.26", "05.10.2026" or ISO. Enter
 * or leaving the field takes it (a complete date already while typing at its end), Esc brings the value back, an unknown date
 * stays red and changes nothing. The calendar button opens the browser's calendar. Drop-in for
 * `<Input type="date">`: `onChange` gets `e.target.value` as ISO.
 */
export function DatePicker({
  label,
  optional,
  hint,
  error,
  wrapperClassName,
  className,
  id,
  value,
  placeholder,
  display = "date",
  defaultYear,
  after,
  disabled,
  min,
  max,
  onChange,
  onFocus,
  onBlur,
  onKeyDown,
  "aria-describedby": ariaDescribedBy,
  ...props
}: DatePickerProps) {
  const generatedId = useId();
  const inputId = id ?? generatedId;
  const { t, i18n } = useTranslation();
  const { formatDate } = useFormat();
  const fieldRef = useRef<HTMLInputElement>(null);
  const pickerRef = useRef<HTMLInputElement>(null);
  const [focused, setFocused] = useState(false);
  const [text, setText] = useState("");
  const [invalid, setInvalid] = useState(false);

  // Gaining focus selects the numbers, so typing replaces them.
  useEffect(() => {
    if (focused) fieldRef.current?.select();
  }, [focused]);

  const emit = (iso: string) => {
    if (iso !== value) onChange?.(changeEvent(iso));
  };

  /** Takes a typed text; false (and red) when it is no date or outside min/max. */
  const commit = (typed: string): boolean => {
    const year = value ? Number(value.slice(0, 4)) : (defaultYear ?? new Date().getFullYear());
    let iso = parseDateInput(typed, year);
    if (iso && after && iso <= after) iso = parseDateInput(typed, year + 1); // changes nothing when a year is typed
    if (iso === null || (iso && ((min && iso < String(min)) || (max && iso > String(max))))) {
      setInvalid(true);
      return false;
    }
    setInvalid(false);
    setText(editText(iso, display));
    emit(iso);
    return true;
  };

  const handleChange = (e: ChangeEvent<HTMLInputElement>) => {
    const typed = e.target.value;
    setText(typed);
    setInvalid(false);
    // Only at the end of the text: while correcting further left, "15.10.2026" without its 1 is a date, but not the one meant.
    if (e.target.selectionStart === typed.length && isCompleteDateInput(typed)) commit(typed);
  };
  const handleFocus = (e: FocusEvent<HTMLInputElement>) => {
    if (!invalid) setText(editText(value, display));
    setFocused(true);
    onFocus?.(e);
  };
  const handleBlur = (e: FocusEvent<HTMLInputElement>) => {
    if (text !== editText(value, display)) commit(text);
    setFocused(false);
    onBlur?.(e);
  };
  const handleKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter") {
      e.preventDefault();
      commit(text);
    } else if (e.key === "Escape" && (invalid || text !== editText(value, display))) {
      // Only the typing is undone; an Esc with nothing typed still closes a dialog.
      e.preventDefault();
      e.stopPropagation();
      setText(editText(value, display));
      setInvalid(false);
    }
    onKeyDown?.(e);
  };

  const shown = focused || invalid ? text : value ? formatDate(value, display) : "";
  const shownError = error ?? (invalid ? t("common.dateInvalid") : undefined);

  return (
    <Field id={inputId} label={label} optional={optional} hint={hint} error={shownError} className={wrapperClassName}>
      <div className="relative">
        <input
          ref={fieldRef}
          id={inputId}
          type="text"
          inputMode="decimal"
          autoComplete="off"
          lang={i18n.resolvedLanguage ?? i18n.language}
          value={shown}
          placeholder={focused ? undefined : (placeholder ?? "–")}
          disabled={disabled}
          aria-invalid={shownError ? true : undefined}
          aria-describedby={describedBy(inputId, hint, shownError, ariaDescribedBy)}
          onChange={handleChange}
          onFocus={handleFocus}
          onBlur={handleBlur}
          onKeyDown={handleKeyDown}
          className={cn(CONTROL_CLASS, "pr-11", className)}
          {...props}
        />
        {/* The browser's calendar, opened by the button; its choice is taken like a typed date. */}
        <input
          ref={pickerRef}
          type="date"
          tabIndex={-1}
          aria-hidden="true"
          value={value}
          min={min}
          max={max}
          disabled={disabled}
          onChange={(e) => {
            setInvalid(false);
            emit(e.target.value);
          }}
          className="pointer-events-none absolute right-0 bottom-0 h-px w-px opacity-0"
        />
        <button
          type="button"
          aria-label={t("common.datePick")}
          title={t("common.datePick")}
          disabled={disabled}
          onClick={() => pickerRef.current && openPicker(pickerRef.current)}
          className="absolute inset-y-0 right-0 flex w-11 items-center justify-center rounded-r-lg text-gray-500 hover:text-gray-800 disabled:cursor-not-allowed disabled:opacity-60 dark:text-gray-400 dark:hover:text-gray-100"
        >
          <CalendarDays size={16} aria-hidden="true" />
        </button>
      </div>
    </Field>
  );
}
