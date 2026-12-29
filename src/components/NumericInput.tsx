import { useEffect, useRef, useState } from 'react';

interface NumericInputProps {
  value: number;
  min: number;
  max: number;
  step?: number;
  onChange: (value: number) => void;
  ariaLabel?: string;
  className?: string;
  autoFocus?: boolean;
  selectOnFocus?: boolean;
  placeholder?: string;
  onCommit?: (value: number) => void;
  onCancel?: () => void;
}

function roundToStepPrecision(val: number, step: number): number {
  if (!Number.isFinite(val)) return val;
  if (step >= 1) return Math.round(val);
  const decimals = Math.max(0, (String(step).split('.')[1] || '').length);
  return Number(val.toFixed(Math.min(4, decimals + 1)));
}

/**
 * Controlled numeric input that allows users to completely clear/erase the field
 * and type any new number freely without premature min/max clamping mid-keystroke.
 */
export function NumericInput({
  value,
  min,
  max,
  step = 1,
  onChange,
  ariaLabel,
  className,
  autoFocus = false,
  selectOnFocus = false,
  placeholder,
  onCommit,
  onCancel,
}: NumericInputProps) {
  const [draft, setDraft] = useState<string>(() => String(value));
  const [focused, setFocused] = useState(false);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const cancelledRef = useRef(false);

  // Sync external updates only when the user isn't actively editing
  useEffect(() => {
    if (!focused) {
      setDraft(String(value));
    }
  }, [value, focused]);

  useEffect(() => {
    if (autoFocus && inputRef.current) {
      inputRef.current.focus();
      inputRef.current.select();
    }
  }, [autoFocus]);

  const commitDraft = (triggerCommitCallback: boolean) => {
    const trimmed = draft.trim();
    if (trimmed === '' || trimmed === '-' || trimmed === '.' || trimmed === '-.') {
      setDraft(String(value));
      if (triggerCommitCallback) onCancel?.();
      return;
    }
    const parsed = Number(trimmed);
    if (!Number.isFinite(parsed)) {
      setDraft(String(value));
      if (triggerCommitCallback) onCancel?.();
      return;
    }
    const clamped = roundToStepPrecision(Math.max(min, Math.min(max, parsed)), step);
    setDraft(String(clamped));
    onChange(clamped);
    if (triggerCommitCallback) onCommit?.(clamped);
  };

  return (
    <input
      ref={inputRef}
      type="text"
      inputMode="decimal"
      role="spinbutton"
      aria-label={ariaLabel}
      aria-valuemin={min}
      aria-valuemax={max}
      aria-valuenow={value}
      placeholder={placeholder}
      value={draft}
      onFocus={(e) => {
        cancelledRef.current = false;
        setFocused(true);
        if (selectOnFocus) {
          e.currentTarget.select();
        }
      }}
      onBlur={() => {
        setFocused(false);
        if (cancelledRef.current) {
          cancelledRef.current = false;
          setDraft(String(value));
          return;
        }
        commitDraft(false);
      }}
      onChange={(e) => {
        const raw = e.target.value;
        // Allow empty, minus sign, digits, and single decimal point freely
        if (raw !== '' && !/^-?\d*\.?\d*$/.test(raw)) return;
        setDraft(raw);

        const trimmed = raw.trim();
        if (trimmed === '' || trimmed === '-' || trimmed === '.' || trimmed === '-.') {
          return;
        }
        const parsed = Number(trimmed);
        // Only push live updates when already inside [min, max] so typing "2" -> "20" -> "200"
        // never clamps back to min or fights the user's cursor.
        if (Number.isFinite(parsed) && parsed >= min && parsed <= max) {
          onChange(roundToStepPrecision(parsed, step));
        }
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          e.stopPropagation();
          commitDraft(true);
          e.currentTarget.blur();
        } else if (e.key === 'Escape') {
          e.preventDefault();
          e.stopPropagation();
          cancelledRef.current = true;
          setDraft(String(value));
          onCancel?.();
          e.currentTarget.blur();
        } else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
          e.preventDefault();
          const current = Number(draft);
          const base = Number.isFinite(current) && draft.trim() !== '' ? current : value;
          const next = roundToStepPrecision(
            Math.max(min, Math.min(max, base + (e.key === 'ArrowUp' ? step : -step))),
            step
          );
          setDraft(String(next));
          onChange(next);
        }
      }}
      className={className}
    />
  );
}
