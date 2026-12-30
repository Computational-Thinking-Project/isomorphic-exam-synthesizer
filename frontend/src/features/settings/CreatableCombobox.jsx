import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, ChevronDown, Plus, X } from 'lucide-react';
import { normalizeSearchText } from './k12ProfileCatalog.js';

function normalizeOption(option) {
  if (typeof option === 'string') {
    return { value: option, label: option, custom: false, meta: '' };
  }
  return {
    value: String(option?.value ?? ''),
    label: String(option?.label ?? option?.value ?? ''),
    custom: Boolean(option?.custom),
    meta: option?.meta ? String(option.meta) : '',
  };
}

export default function CreatableCombobox({
  id,
  name,
  label,
  value = '',
  onChange,
  options = [],
  creatable = true,
  placeholder = '',
  disabled = false,
  error = '',
  ariaInvalid = false,
  ariaDescribedBy,
  onCreateOption,
  onSelectOption,
  onClear,
  validateCreate,
  badgeLabel = '',
  helperText = '',
  inputType = 'text',
  inputAttributes = {},
}) {
  const rootRef = useRef(null);
  const [open, setOpen] = useState(false);
  const [filterActive, setFilterActive] = useState(false);
  const [highlightIndex, setHighlightIndex] = useState(0);

  const normalizedOptions = useMemo(() => {
    const seen = new Set();
    const list = [];
    for (const raw of options) {
      const opt = normalizeOption(raw);
      const normKey = normalizeSearchText(opt.value);
      if (!opt.value || seen.has(normKey)) continue;
      seen.add(normKey);
      list.push(opt);
    }
    return list;
  }, [options]);

  const trimmedValue = String(value ?? '').trim();
  const normalizedQuery = normalizeSearchText(trimmedValue);

  const filteredOptions = useMemo(() => {
    if (!filterActive || !normalizedQuery) return normalizedOptions;
    return normalizedOptions.filter((opt) => (
      normalizeSearchText(opt.label).includes(normalizedQuery)
      || normalizeSearchText(opt.value).includes(normalizedQuery)
    ));
  }, [filterActive, normalizedOptions, normalizedQuery]);

  const hasExactMatch = useMemo(() => {
    if (!normalizedQuery) return true;
    return normalizedOptions.some((opt) => (
      normalizeSearchText(opt.value) === normalizedQuery
      || normalizeSearchText(opt.label) === normalizedQuery
    ));
  }, [normalizedOptions, normalizedQuery]);

  const canCreate = Boolean(creatable && trimmedValue && !hasExactMatch);
  const createError = useMemo(
    () => (canCreate && validateCreate ? String(validateCreate(trimmedValue) || '') : ''),
    [canCreate, trimmedValue, validateCreate],
  );

  const visibleEntries = useMemo(() => {
    const entries = filteredOptions.map((opt) => ({ kind: 'option', ...opt }));
    if (canCreate && !createError) {
      entries.push({ kind: 'create', value: trimmedValue, label: `Tạo mới "${trimmedValue}"` });
    }
    return entries;
  }, [canCreate, createError, filteredOptions, trimmedValue]);

  useEffect(() => {
    if (!open || typeof document === 'undefined' || !document.addEventListener) return undefined;

    function handlePointerDown(event) {
      if (rootRef.current && !rootRef.current.contains(event.target)) {
        setOpen(false);
        setFilterActive(false);
      }
    }

    document.addEventListener('pointerdown', handlePointerDown);
    return () => document.removeEventListener('pointerdown', handlePointerDown);
  }, [open]);

  function selectOption(entry) {
    setOpen(false);
    setFilterActive(false);
    if (onSelectOption) {
      onSelectOption(entry);
    } else {
      onChange(entry.value);
    }
  }

  function createAndSelect(nextValue) {
    setOpen(false);
    setFilterActive(false);
    if (onCreateOption) {
      onCreateOption(nextValue);
    } else {
      onChange(nextValue);
    }
  }

  function handleKeyDown(event) {
    if (disabled) return;

    if (event.key === 'ArrowDown') {
      event.preventDefault();
      if (!open) {
        setOpen(true);
        setHighlightIndex(0);
        return;
      }
      setHighlightIndex((prev) => (visibleEntries.length ? (prev + 1) % visibleEntries.length : 0));
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      if (!open) {
        setOpen(true);
        setHighlightIndex(Math.max(0, visibleEntries.length - 1));
        return;
      }
      setHighlightIndex((prev) => (
        visibleEntries.length ? (prev - 1 + visibleEntries.length) % visibleEntries.length : 0
      ));
    } else if (event.key === 'Enter' && open && visibleEntries.length > 0) {
      event.preventDefault();
      const target = visibleEntries[highlightIndex] ?? visibleEntries[0];
      if (target.kind === 'create') {
        createAndSelect(target.value);
      } else {
        selectOption(target);
      }
    } else if (event.key === 'Escape' && open) {
      event.preventDefault();
      event.stopPropagation();
      setOpen(false);
      setFilterActive(false);
    }
  }

  const listboxId = `${id}-listbox`;

  return (
    <div ref={rootRef} className="relative min-w-0">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <label htmlFor={id} className="block text-sm font-semibold text-[var(--atelier-ink-strong)]">
          {label}
        </label>
        {badgeLabel && (
          <span className="atelier-chip atelier-chip--warning !py-0.5 !text-[11px]">
            {badgeLabel}
          </span>
        )}
      </div>

      <div className="relative mt-2">
        <input
          {...inputAttributes}
          id={id}
          name={name}
          type={inputType}
          value={value}
          placeholder={placeholder}
          disabled={disabled}
          role="combobox"
          aria-expanded={open}
          aria-controls={open ? listboxId : undefined}
          aria-autocomplete="list"
          aria-invalid={ariaInvalid}
          aria-describedby={ariaDescribedBy}
          onFocus={() => {
            if (!disabled) {
              setOpen(true);
              setFilterActive(false);
              setHighlightIndex(0);
            }
          }}
          onChange={(event) => {
            onChange(event.target.value);
            if (!disabled) {
              setOpen(true);
              setFilterActive(true);
              setHighlightIndex(0);
            }
          }}
          onKeyDown={handleKeyDown}
          className={`atelier-input block min-w-0 pr-16 ${
            error ? '!border-[var(--atelier-danger)] !bg-[var(--atelier-danger-bg)]' : ''
          }`}
        />

        <div className="absolute inset-y-0 right-1.5 flex items-center gap-0.5">
          {trimmedValue && !disabled && (
            <button
              type="button"
              aria-label={`Xóa ${label}`}
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => {
                if (onClear) {
                  onClear();
                } else {
                  onChange('');
                }
                setOpen(true);
                setFilterActive(false);
              }}
              className="inline-flex h-7 w-7 items-center justify-center rounded-full text-[var(--atelier-ink-muted)] transition-colors hover:bg-[var(--atelier-canvas-band)] hover:text-[var(--atelier-ink-strong)]"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          )}
          <button
            type="button"
            disabled={disabled}
            aria-label={`Mở danh sách ${label}`}
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => {
              if (disabled) return;
              setOpen((prev) => !prev);
              setFilterActive(false);
              setHighlightIndex(0);
            }}
            className="inline-flex h-7 w-7 items-center justify-center rounded-full text-[var(--atelier-ink-muted)] transition-colors hover:bg-[var(--atelier-canvas-band)] hover:text-[var(--atelier-ink-strong)] disabled:opacity-40"
          >
            <ChevronDown
              className={`h-4 w-4 transition-transform ${open ? 'rotate-180' : ''}`}
              aria-hidden="true"
            />
          </button>
        </div>

        {open && !disabled && (
          <div id={listboxId} role="listbox" aria-label={label} className="ws-combobox-popover">
            {visibleEntries.length === 0 && !createError ? (
              <p className="px-3 py-2.5 text-xs text-[var(--atelier-ink-muted)]">
                Không có lựa chọn phù hợp.
              </p>
            ) : (
              visibleEntries.map((entry, idx) => {
                const highlighted = idx === highlightIndex;
                if (entry.kind === 'create') {
                  return (
                    <button
                      key={`create:${entry.value}`}
                      type="button"
                      role="option"
                      aria-selected={false}
                      onMouseDown={(event) => event.preventDefault()}
                      onMouseEnter={() => setHighlightIndex(idx)}
                      onClick={() => createAndSelect(entry.value)}
                      className={`ws-combobox-create ${highlighted ? 'ws-combobox-option--active' : ''}`}
                    >
                      <Plus className="h-4 w-4 shrink-0" aria-hidden="true" />
                      <span className="truncate">Tạo mới &ldquo;{entry.value}&rdquo;</span>
                    </button>
                  );
                }

                const isSelected = normalizeSearchText(entry.value) === normalizedQuery;
                return (
                  <button
                    key={entry.value}
                    type="button"
                    role="option"
                    aria-selected={isSelected}
                    onMouseDown={(event) => event.preventDefault()}
                    onMouseEnter={() => setHighlightIndex(idx)}
                    onClick={() => selectOption(entry)}
                    className={`ws-combobox-option ${
                      highlighted || isSelected ? 'ws-combobox-option--active' : ''
                    }`}
                  >
                    <span className="flex min-w-0 items-center gap-2">
                      <span className="truncate">{entry.label}</span>
                      {entry.custom && (
                        <span className="atelier-chip atelier-chip--warning shrink-0 !px-1.5 !py-0.5 !text-[10px]">
                          Đã tạo
                        </span>
                      )}
                    </span>
                    <span className="flex shrink-0 items-center gap-2">
                      {entry.meta && (
                        <span className="text-[11px] font-medium text-[var(--atelier-ink-muted)]">
                          {entry.meta}
                        </span>
                      )}
                      {isSelected && <Check className="h-4 w-4 shrink-0 text-[var(--atelier-ink-emphasis)]" aria-hidden="true" />}
                    </span>
                  </button>
                );
              })
            )}
            {createError && (
              <p role="alert" className="atelier-inset atelier-inset--danger mt-1 px-3 py-2 text-xs font-semibold">
                {createError}
              </p>
            )}
          </div>
        )}
      </div>

      {helperText && (
        <p className="mt-1.5 text-xs leading-relaxed text-[var(--atelier-ink-muted)]">
          {helperText}
        </p>
      )}
    </div>
  );
}
