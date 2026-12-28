/**
 * Settings-page building blocks: groups with their "More options", rows (name and help come from
 * the catalog), and the controls, which all save by themselves. Generic UI primitives come from
 * `@/components/ui`; only Settings-specific ones live here.
 */
import {
  useContext,
  useEffect,
  useRef,
  useState,
  type FocusEvent,
  type KeyboardEvent,
  type ReactNode,
} from 'react';
import { ArrowRight, Check, ChevronDown, CircleAlert, FolderOpen, Loader2, Plus, X } from 'lucide-react';
import { Button, ErrorState, Input, Select, Skeleton, Switch, controlBase, type SelectOption } from '@/components/ui';
import { cn } from '@/lib/cn';
import type { Tone } from '@/lib/labels';
import { FileBrowser } from '@/features/import/FileBrowser';
import { useSaveState } from './api';
import { groupInfo, isFolded, settingInfo, type GroupKey, type SettingKey } from './catalog';
import { addChips, isAbsolutePath, normalizePattern, type CardOption, type ChipCheck } from './mapping';
import { TargetContext } from './target';

/** Size of the text fields and selects on this page. */
export const FIELD = '[&_input]:h-[46px] [&_input]:rounded-[10px] [&_input]:px-3.5 [&_input]:text-[15px]';
const SELECT = '[&_select]:h-[46px] [&_select]:rounded-[10px] [&_select]:pl-3.5 [&_select]:text-base';

/* ================================================================== groups */

/** Heading of a group; its cards follow. */
export function Group({ group, children }: { group: GroupKey; children: ReactNode }) {
  const { title, desc } = groupInfo(group);
  const id = `group-${group}`;
  return (
    <section aria-labelledby={id} className="flex min-w-0 flex-col gap-3.5">
      <div>
        <h2 id={id} className="text-[22px] font-semibold">
          {title}
        </h2>
        {desc && <p className="text-mid">{desc}</p>}
      </div>
      {children}
    </section>
  );
}

/** A card of rows. `more` holds the options most people never need, folded away. */
export function GroupCard({
  group,
  children,
  more,
  startOpen = false,
}: {
  group: GroupKey;
  children: ReactNode;
  more?: ReactNode;
  /** Unfold from the start: something in there needs a look. */
  startOpen?: boolean;
}) {
  const target = useContext(TargetContext);
  const wanted = isFolded(target.key, group);
  const [open, setOpen] = useState(startOpen || wanted);
  useEffect(() => {
    if (wanted) setOpen(true);
  }, [wanted, target.visit]);
  return (
    <div className="min-w-0 divide-y divide-ink-950 overflow-hidden rounded-2xl bg-ink-900">
      {children}
      {more && (
        <button
          type="button"
          aria-expanded={open}
          onClick={() => setOpen((o) => !o)}
          className="flex w-full items-center gap-3 px-[22px] py-4 text-left transition-colors hover:bg-ink-850/60 focus-visible:-outline-offset-2"
        >
          <ChevronDown className={cn('h-5 w-5 shrink-0 text-mid transition-transform', open && 'rotate-180')} aria-hidden />
          <span className="min-w-0 flex-1">
            <span className="font-medium">{open ? 'Hide the extra options' : 'More options'}</span>
            {!open && <span className="block text-[15px] text-mid">{groupInfo(group).more}</span>}
          </span>
        </button>
      )}
      {open && more}
    </div>
  );
}

/* ================================================================== rows */

export interface RowIds {
  id: string;
  labelId: string;
  helpId: string;
}

interface RowTexts {
  row: SettingKey;
  /** Tells rows of the same setting apart (one per downloads folder or media app). */
  part?: string | number;
  /** Replace the catalog's text, for example to name the app. */
  label?: ReactNode;
  help?: ReactNode;
  /** Extra line under the help text (status, warnings). */
  aside?: ReactNode;
}

export interface RowProps extends RowTexts {
  /** `inline`: a small control that stays beside the text. `beside`: wraps under it when narrow. */
  layout?: 'inline' | 'beside' | 'below';
  /** The control is one form element, so the name is its <label>. */
  field?: boolean;
  children: (ids: RowIds) => ReactNode;
}

/** One setting: its name and what it does, then the control. */
export function Row({ row, part, label, help, aside, layout = 'beside', field, children }: RowProps) {
  const info = settingInfo(row);
  const id = part === undefined ? `set-${row}` : `set-${row}-${part}`;
  const ids: RowIds = { id, labelId: `${id}-label`, helpId: `${id}-help` };
  const helpText = help ?? info.help;
  const Label = field ? 'label' : 'div';
  const { ref, found } = useTarget(row);
  return (
    <div
      ref={ref}
      data-setting={row}
      className={cn(
        'flex items-center justify-between gap-x-6 gap-y-3 px-[22px] py-[18px] transition-colors duration-700',
        layout === 'inline' ? 'flex-nowrap' : 'flex-wrap',
        found && 'bg-tint-accent',
      )}
    >
      <div className={cn('min-w-0', layout === 'inline' ? 'flex-1' : layout === 'beside' ? 'flex-[1_1_240px]' : 'basis-full')}>
        <Label id={ids.labelId} htmlFor={field ? id : undefined} className="block text-[17px] font-semibold leading-[1.4]">
          {label ?? info.label}
        </Label>
        {helpText && (
          <p id={ids.helpId} className="text-[15px] text-mid">
            {helpText}
          </p>
        )}
        {aside}
      </div>
      <div className={cn('min-w-0', layout === 'below' ? 'basis-full' : 'flex-none max-w-full')}>{children(ids)}</div>
    </div>
  );
}

/** Brings the row into view and marks it for a moment when a link points at it. */
function useTarget(row: SettingKey) {
  const target = useContext(TargetContext);
  const ref = useRef<HTMLDivElement>(null);
  const [found, setFound] = useState(false);
  useEffect(() => {
    const el = ref.current;
    // With several folders or apps, the first one stands for all.
    if (target.key !== row || !el || document.querySelector(`[data-setting="${row}"]`) !== el) return;
    setFound(true);
    const raf = requestAnimationFrame(() => {
      el.scrollIntoView({ block: 'center' });
      el.querySelector<HTMLElement>('input, select, button')?.focus({ preventScroll: true });
    });
    const timer = setTimeout(() => setFound(false), 2500);
    return () => {
      cancelAnimationFrame(raf);
      clearTimeout(timer);
    };
  }, [target.key, target.visit, row]);
  return { ref, found };
}

/** Placeholder shaped like a few rows. */
export function RowSkeleton({ rows = 3 }: { rows?: number }) {
  return (
    <div aria-busy="true" aria-label="Loading" className="divide-y divide-ink-950 overflow-hidden rounded-2xl bg-ink-900">
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="flex items-center justify-between gap-6 px-[22px] py-[18px]">
          <div className="flex min-w-0 flex-1 flex-col gap-2">
            <Skeleton className="h-5 w-48 max-w-full" />
            <Skeleton className="h-4 w-4/5" />
          </div>
          <Skeleton className="h-[30px] w-[52px] !rounded-full" />
        </div>
      ))}
    </div>
  );
}

export function LoadError({ error, onRetry, what }: { error: unknown; onRetry: () => void; what: string }) {
  return (
    <div className="rounded-2xl bg-ink-900 px-[22px]">
      <ErrorState compact error={error} onRetry={onRetry} title={`Could not load ${what}`} />
    </div>
  );
}

/* ================================================================== toggle */

export function ToggleRow({
  checked,
  onChange,
  disabled,
  ...texts
}: RowTexts & { checked: boolean; onChange: (v: boolean) => void; disabled?: boolean }) {
  return (
    <Row {...texts} field layout="inline">
      {({ id, helpId }) => (
        <span className="flex min-h-11 items-center gap-2.5">
          <span className="w-7 text-right text-mid" aria-hidden>
            {checked ? 'On' : 'Off'}
          </span>
          <Switch id={id} size="lg" aria-describedby={helpId} checked={checked} onChange={onChange} disabled={disabled} />
        </span>
      )}
    </Row>
  );
}

/* ================================================================== a few buttons, one chosen */

export interface SegOption<V extends string> {
  value: V;
  label: string;
}

export function SegmentedRow<V extends string>({
  options,
  value,
  onChange,
  ...texts
}: RowTexts & { options: readonly SegOption<V>[]; value: V | null; onChange: (v: V) => void }) {
  return (
    <Row {...texts} layout="below">
      {({ id, labelId, helpId }) => (
        <div id={id} role="group" aria-labelledby={labelId} aria-describedby={helpId} className="flex flex-wrap gap-2">
          {options.map((o) => (
            <Button
              key={o.value}
              size="xl"
              variant={o.value === value ? 'primary' : 'secondary'}
              aria-pressed={o.value === value}
              onClick={() => o.value !== value && onChange(o.value)}
            >
              {o.label}
            </Button>
          ))}
        </div>
      )}
    </Row>
  );
}

/* ================================================================== choices with an explanation */

export function RadioRow<V extends string>({
  options,
  value,
  onChange,
  ...texts
}: RowTexts & { options: readonly CardOption<V>[]; value: V | null; onChange: (v: V) => void }) {
  return (
    <Row {...texts} layout="below">
      {({ id, labelId }) => (
        <div id={id} role="radiogroup" aria-labelledby={labelId} className="flex flex-col gap-2">
          {options.map((o) => {
            const on = o.value === value;
            return (
              <label
                key={o.value}
                className={cn(
                  'flex cursor-pointer items-start gap-3.5 rounded-xl border px-4 py-3 transition-colors',
                  'focus-within:ring-2 focus-within:ring-ring/50',
                  on ? 'border-accent bg-tint-accent' : 'border-ink-800 hover:border-muted',
                )}
              >
                <input
                  type="radio"
                  name={id}
                  value={o.value}
                  checked={on}
                  onChange={() => onChange(o.value)}
                  className={cn(
                    'mt-px h-[22px] w-[22px] shrink-0 cursor-pointer appearance-none rounded-full focus:outline-none',
                    on ? 'border-[7px] border-accent' : 'border-2 border-muted',
                  )}
                />
                <span className="min-w-0 flex-1">
                  <span className="font-semibold">{o.label}</span>
                  {o.tag && <span className="ml-2.5 text-sm font-medium text-success">{o.tag}</span>}
                  <span className="block text-[15px] text-mid">{o.description}</span>
                </span>
              </label>
            );
          })}
        </div>
      )}
    </Row>
  );
}

/* ================================================================== select */

export function SelectRow<V extends string>({
  options,
  value,
  onChange,
  ...texts
}: RowTexts & { options: readonly SelectOption<V>[]; value: V; onChange: (v: V) => void }) {
  return (
    <Row {...texts} field>
      {({ id, helpId }) => (
        <Select<V>
          id={id}
          aria-describedby={helpId}
          className={cn(SELECT, 'w-[300px] max-w-full')}
          value={value}
          options={options}
          onChange={onChange}
        />
      )}
    </Row>
  );
}

/* ================================================================== folder */

const checkPath = (v: string) => (isAbsolutePath(v) ? null : 'Use a full path, like /media/downloads.');

/** A folder: type it (saves on Enter or when leaving the field, Escape restores), or choose it. */
export function PathRow({
  value,
  onCommit,
  placeholder,
  allowEmpty = true,
  autoFocus,
  ...texts
}: RowTexts & { value: string; onCommit: (v: string) => void; placeholder?: string; allowEmpty?: boolean; autoFocus?: boolean }) {
  const [text, setText] = useState(value);
  const [error, setError] = useState<string | null>(null);
  const [browsing, setBrowsing] = useState(false);
  useEffect(() => setText(value), [value]);

  const commit = (raw: string) => {
    const v = raw.trim();
    if (v === value.trim()) {
      setError(null);
      return;
    }
    if (!v && !allowEmpty) {
      setError('This can’t be empty.');
      return;
    }
    const problem = v ? checkPath(v) : null;
    setError(problem);
    if (!problem) onCommit(v);
  };

  const onKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      commit(text);
    } else if (e.key === 'Escape') {
      setText(value);
      setError(null);
    }
  };

  return (
    <Row {...texts} field layout="below">
      {({ id, helpId }) => (
        <div className="flex flex-col gap-2">
          <div className="flex flex-wrap gap-2">
            <Input
              id={id}
              mono
              className={cn(FIELD, 'min-w-0 flex-[1_1_200px]')}
              value={text}
              placeholder={placeholder}
              invalid={!!error}
              autoFocus={autoFocus}
              aria-describedby={error ? `${helpId} ${id}-err` : helpId}
              onChange={(e) => setText(e.target.value)}
              onBlur={(e) => {
                // Cancel must not save what is being cancelled.
                if (!(e.relatedTarget as HTMLElement | null)?.closest('[data-no-commit]')) commit(text);
              }}
              onKeyDown={onKey}
              spellCheck={false}
              autoComplete="off"
            />
            <Button
              size="xl"
              leftIcon={<FolderOpen className="h-[18px] w-[18px]" aria-hidden />}
              aria-expanded={browsing}
              aria-controls={`${id}-browser`}
              onClick={() => setBrowsing((b) => !b)}
            >
              {browsing ? 'Close' : 'Choose folder'}
            </Button>
          </div>
          {error && (
            <p id={`${id}-err`} role="alert" className="text-[15px] text-danger">
              {error}
            </p>
          )}
          {browsing && (
            <div id={`${id}-browser`} className="dense overflow-hidden rounded-[10px] border border-ink-800">
              <FileBrowser
                dirsOnly
                selected={new Set()}
                onToggle={() => undefined}
                maxHeight="260px"
                onPickDir={(p) => {
                  setBrowsing(false);
                  setText(p);
                  commit(p);
                }}
              />
            </div>
          )}
        </div>
      )}
    </Row>
  );
}

/* ================================================================== list of short texts */

const addButton =
  'inline-flex min-h-10 items-center gap-1.5 rounded-lg px-3 text-[15px] font-medium text-mid hover:bg-ink-850 hover:text-ice-100';

export function ChipsRow({
  value,
  onChange,
  normalize = normalizePattern,
  check,
  split = true,
  placeholder,
  noun,
  ...texts
}: RowTexts & {
  value: readonly string[];
  onChange: (next: string[]) => void;
  normalize?: (s: string) => string;
  check?: ChipCheck;
  /** Split typed text on spaces/commas into several entries (off for paths). */
  split?: boolean;
  placeholder: string;
  /** What one entry is: "folder", "file type". */
  noun: string;
}) {
  const [adding, setAdding] = useState(false);
  const [text, setText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const addRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (adding) inputRef.current?.focus();
  }, [adding]);

  const tryAdd = (close: boolean) => {
    if (!text.trim()) {
      setError(null);
      if (close) setAdding(false);
      return;
    }
    const { next, error: problem } = addChips(value, text, normalize, check, split);
    setError(problem);
    const added = next.length !== value.length;
    if (added) onChange(next);
    // Clear what was accepted; keep the text only when nothing could be added.
    if (!problem || added) setText('');
    if (!problem && close) setAdding(false);
  };

  const onKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      tryAdd(false);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      setText('');
      setError(null);
      setAdding(false);
      addRef.current?.focus();
    }
  };

  return (
    <Row {...texts} layout="below">
      {({ id, labelId, helpId }) => (
        <div className="flex flex-col gap-2">
          <ul id={id} aria-labelledby={labelId} aria-describedby={helpId} className="flex flex-wrap items-center gap-2">
            {value.map((v) => (
              <li key={v} className="inline-flex min-h-10 items-center gap-1 rounded-lg bg-ink-850 pl-3 pr-1 font-mono text-sm">
                <span className="[overflow-wrap:anywhere]">{v}</span>
                <button
                  type="button"
                  aria-label={`Remove ${v}`}
                  onClick={() => onChange(value.filter((x) => x !== v))}
                  className="flex h-8 w-8 items-center justify-center rounded-md text-muted hover:text-ice-100"
                >
                  <X className="h-4 w-4" aria-hidden />
                </button>
              </li>
            ))}
            <li className="inline-flex">
              {adding ? (
                <input
                  ref={inputRef}
                  value={text}
                  onChange={(e) => {
                    setText(e.target.value);
                    setError(null);
                  }}
                  onKeyDown={onKey}
                  onBlur={() => tryAdd(true)}
                  placeholder={placeholder}
                  aria-label={`Add a ${noun}`}
                  aria-invalid={!!error || undefined}
                  aria-describedby={error ? `${id}-err` : undefined}
                  spellCheck={false}
                  autoComplete="off"
                  className={cn(controlBase, 'h-10 !w-44 px-3 font-mono text-sm')}
                />
              ) : (
                <button ref={addRef} type="button" aria-label={`Add a ${noun}`} onClick={() => setAdding(true)} className={addButton}>
                  <Plus className="h-4 w-4" aria-hidden />
                  Add
                </button>
              )}
            </li>
          </ul>
          {error && (
            <p id={`${id}-err`} role="alert" className="text-[15px] text-danger">
              {error}
            </p>
          )}
        </div>
      )}
    </Row>
  );
}

/* ================================================================== pairs */

export interface Pair {
  a: string;
  b: string;
}

const complete = (rows: Pair[]) =>
  rows.map((p) => ({ a: p.a.trim(), b: p.b.trim() })).filter((p) => p.a.length > 0 && p.b.length > 0);

/**
 * "left → right" rows. Edits stay local until a row loses focus; only complete rows are saved.
 * Removing a row or changing a select saves straight away.
 */
export function PairsRow({
  leftHead,
  rightHead,
  value,
  onCommit,
  addLabel,
  leftPlaceholder,
  rightPlaceholder,
  rightOptions,
  defaultRight = '',
  ...texts
}: RowTexts & {
  leftHead: string;
  rightHead: string;
  value: Pair[];
  onCommit: (rows: Pair[]) => void;
  addLabel: string;
  leftPlaceholder?: string;
  rightPlaceholder?: string;
  /** Render the right side as a select instead of a text input. */
  rightOptions?: readonly SelectOption[];
  defaultRight?: string;
}) {
  const [rows, setRows] = useState<Pair[]>(value);
  const committed = useRef(JSON.stringify(value));
  const firstInputs = useRef<(HTMLInputElement | null)[]>([]);
  const focusNew = useRef(false);

  useEffect(() => {
    const s = JSON.stringify(value);
    if (s !== committed.current) {
      committed.current = s;
      setRows(value);
    }
  }, [value]);

  useEffect(() => {
    if (focusNew.current) {
      focusNew.current = false;
      firstInputs.current[rows.length - 1]?.focus();
    }
  }, [rows.length]);

  const commit = (next: Pair[]) => {
    const clean = complete(next);
    const s = JSON.stringify(clean);
    if (s === committed.current) return;
    committed.current = s;
    onCommit(clean);
  };

  const setRow = (i: number, patch: Partial<Pair>) => setRows(rows.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  const onRowBlur = (e: FocusEvent<HTMLDivElement>) => {
    if (!e.currentTarget.contains(e.relatedTarget as Node | null)) commit(rows);
  };

  return (
    <Row {...texts} layout="below">
      {({ id, labelId, helpId }) => (
        <div id={id} role="group" aria-labelledby={labelId} aria-describedby={helpId} className="flex flex-col gap-2">
          {rows.length > 0 && (
            <div className="hidden gap-2 text-sm text-muted sm:flex" aria-hidden>
              <span className="flex-1">{leftHead}</span>
              <span className="w-4" />
              <span className="flex-1">{rightHead}</span>
              <span className="w-10" />
            </div>
          )}
          {rows.map((p, i) => (
            <div key={i} className="flex flex-wrap items-center gap-2 sm:flex-nowrap" onBlur={onRowBlur}>
              <Input
                ref={(el) => {
                  firstInputs.current[i] = el;
                }}
                mono
                className={cn(FIELD, 'min-w-0 flex-[1_1_140px]')}
                value={p.a}
                placeholder={leftPlaceholder}
                aria-label={`${leftHead} ${i + 1}`}
                onChange={(e) => setRow(i, { a: e.target.value })}
                onKeyDown={(e) => e.key === 'Enter' && commit(rows)}
                spellCheck={false}
                autoComplete="off"
              />
              <ArrowRight className="h-4 w-4 shrink-0 text-accent" aria-hidden />
              {rightOptions ? (
                <Select
                  className={cn(SELECT, 'min-w-0 flex-[1_1_140px]')}
                  value={p.b || defaultRight}
                  options={rightOptions}
                  aria-label={`${rightHead} ${i + 1}`}
                  onChange={(v) => {
                    const next = rows.map((r, j) => (j === i ? { ...r, b: v } : r));
                    setRows(next);
                    commit(next);
                  }}
                />
              ) : (
                <Input
                  mono
                  className={cn(FIELD, 'min-w-0 flex-[1_1_140px]')}
                  value={p.b}
                  placeholder={rightPlaceholder}
                  aria-label={`${rightHead} ${i + 1}`}
                  onChange={(e) => setRow(i, { b: e.target.value })}
                  onKeyDown={(e) => e.key === 'Enter' && commit(rows)}
                  spellCheck={false}
                  autoComplete="off"
                />
              )}
              <button
                type="button"
                aria-label={`Remove row ${i + 1}`}
                onClick={() => {
                  const next = rows.filter((_, j) => j !== i);
                  setRows(next);
                  commit(next);
                }}
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-muted hover:bg-ink-850 hover:text-ice-100"
              >
                <X className="h-5 w-5" aria-hidden />
              </button>
            </div>
          ))}
          <button
            type="button"
            onClick={() => {
              focusNew.current = true;
              setRows([...rows, { a: '', b: rightOptions ? defaultRight : '' }]);
            }}
            className={cn(addButton, 'self-start')}
          >
            <Plus className="h-4 w-4" aria-hidden />
            {addLabel}
          </button>
        </div>
      )}
    </Row>
  );
}

/* ================================================================== connection */

const CONN_TONE: Record<Tone, string> = {
  neutral: 'text-muted',
  info: 'text-mid',
  success: 'text-success',
  warning: 'text-warning',
  danger: 'text-danger',
  brand: 'text-accent',
};

/** Something Schema talks to: whether it works, and buttons for it. */
export function ConnRow({
  tone,
  status,
  detail,
  buttons,
  ...texts
}: RowTexts & {
  tone: Tone;
  status: string;
  /** Under the status: the error message, or a form. */
  detail?: ReactNode;
  buttons?: ReactNode;
}) {
  const on = tone !== 'neutral' && tone !== 'info';
  return (
    <Row {...texts} layout="below">
      {({ id }) => (
        <div id={id} className="flex flex-col gap-3">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <span role="status" className={cn('flex min-w-0 flex-[1_1_180px] items-center gap-2.5 font-medium', CONN_TONE[tone])}>
              <span aria-hidden className={cn('h-2.5 w-2.5 shrink-0 rounded-full border-2 border-current', on && 'bg-current')} />
              {status}
            </span>
            {buttons && <div className="flex flex-wrap gap-2">{buttons}</div>}
          </div>
          {detail}
        </div>
      )}
    </Row>
  );
}

/* ================================================================== save note */

/** Under the search box: "Changes save by themselves", then what was saved, or what went wrong. */
export function SaveNote() {
  const { status, what, retry } = useSaveState();
  return (
    <p role="status" aria-live="polite" className="flex min-h-6 items-center gap-2 text-sm text-muted">
      {status === 'saving' ? (
        <>
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
          Saving
        </>
      ) : status === 'error' ? (
        <>
          <CircleAlert className="h-4 w-4 text-danger" aria-hidden />
          <span className="text-danger">That could not be saved</span>
          {retry && (
            <button type="button" onClick={retry} className="font-medium text-accent hover:underline">
              Try again
            </button>
          )}
        </>
      ) : (
        <>
          <Check className="h-4 w-4 shrink-0 text-success" aria-hidden />
          {status === 'saved' ? `Saved: ${what}` : 'Changes save by themselves'}
        </>
      )}
    </p>
  );
}
