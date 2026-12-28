import { useRef, useState, type DragEvent, type KeyboardEvent } from 'react';
import { ArrowDown, ArrowUp, GripVertical } from 'lucide-react';
import type { ProvidersOut } from '@/api/types';
import { IconButton } from '@/components/ui';
import { cn } from '@/lib/cn';
import { providerLabel } from '@/lib/labels';
import { useSaveProviders } from '../api';
import { EDIT_KINDS, KIND_PLURAL, moveItem, type EditKind } from '../mapping';

/** Which source is asked first, per kind of file. Drag, or use the arrows. */
export function SourceOrder({ data }: { data: ProvidersOut }) {
  const save = useSaveProviders();
  const [announce, setAnnounce] = useState('');
  const onChange = (kind: EditKind, next: string[], moved: string) => {
    setAnnounce(`${providerLabel(moved)} is now number ${next.indexOf(moved) + 1} for ${KIND_PLURAL[kind]}.`);
    void save({ priority: { [kind]: next } }, 'which source to ask first');
  };
  return (
    <div className="grid grid-cols-1 gap-5 sm:grid-cols-3">
      {EDIT_KINDS.map((k) => (
        <OrderList
          key={k}
          kind={k}
          order={data.priority[k] ?? []}
          disabled={data.disabled}
          onChange={(next, moved) => onChange(k, next, moved)}
        />
      ))}
      <p className="sr-only" aria-live="polite">
        {announce}
      </p>
    </div>
  );
}

/** Drag-ordered list; Alt+↑/↓ (or the arrow buttons) reorder from the keyboard. */
function OrderList({
  kind,
  order,
  disabled,
  onChange,
}: {
  kind: EditKind;
  order: string[];
  disabled: string[];
  onChange: (next: string[], moved: string) => void;
}) {
  const [dragging, setDragging] = useState<number | null>(null);
  const [over, setOver] = useState<number | null>(null);
  const items = useRef<(HTMLLIElement | null)[]>([]);
  const headId = `order-${kind}`;

  const move = (from: number, to: number, refocus = false) => {
    if (to < 0 || to >= order.length || from === to) return;
    onChange(moveItem(order, from, to), order[from]);
    if (refocus) requestAnimationFrame(() => items.current[to]?.focus());
  };

  const onKey = (e: KeyboardEvent<HTMLLIElement>, i: number) => {
    if (!(e.altKey || e.ctrlKey || e.metaKey)) return;
    if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
    e.preventDefault();
    move(i, e.key === 'ArrowUp' ? i - 1 : i + 1, true);
  };

  return (
    <div className="flex min-w-0 flex-col gap-2">
      <h3 id={headId} className="font-semibold">
        {KIND_PLURAL[kind]}
      </h3>
      {order.length === 0 ? (
        <p className="text-[15px] text-mid">No sources for this kind.</p>
      ) : (
        <ol className="flex flex-col gap-1.5" aria-labelledby={headId}>
          {order.map((name, i) => {
            const off = disabled.includes(name);
            return (
              <li
                key={name}
                ref={(el) => {
                  items.current[i] = el;
                }}
                tabIndex={0}
                draggable
                aria-label={`${providerLabel(name)}, number ${i + 1} of ${order.length}${off ? ', turned off' : ''}. Alt plus arrow keys to move.`}
                onKeyDown={(e) => onKey(e, i)}
                onDragStart={(e: DragEvent) => {
                  setDragging(i);
                  e.dataTransfer.effectAllowed = 'move';
                  e.dataTransfer.setData('text/plain', name);
                }}
                onDragOver={(e) => {
                  e.preventDefault();
                  setOver(i);
                }}
                onDragLeave={() => setOver((o) => (o === i ? null : o))}
                onDrop={(e) => {
                  e.preventDefault();
                  if (dragging !== null) move(dragging, i);
                  setDragging(null);
                  setOver(null);
                }}
                onDragEnd={() => {
                  setDragging(null);
                  setOver(null);
                }}
                className={cn(
                  'flex min-h-12 cursor-grab items-center gap-1.5 rounded-[10px] border bg-ink-950 pl-3 pr-1.5 text-[15px] transition-colors active:cursor-grabbing',
                  over === i && dragging !== null && dragging !== i ? 'border-accent' : 'border-ink-800',
                  dragging === i && 'opacity-50',
                  off && 'text-muted',
                )}
              >
                <span className="tabular w-4 text-muted" aria-hidden>
                  {i + 1}
                </span>
                <span className="min-w-0 flex-1 truncate">
                  {providerLabel(name)}
                  {off && <span className="ml-1.5 text-sm">(off)</span>}
                </span>
                <IconButton
                  label={`Move ${providerLabel(name)} up`}
                  icon={<ArrowUp className="h-4 w-4" />}
                  size="md"
                  tooltip={false}
                  disabled={i === 0}
                  onClick={() => move(i, i - 1)}
                />
                <IconButton
                  label={`Move ${providerLabel(name)} down`}
                  icon={<ArrowDown className="h-4 w-4" />}
                  size="md"
                  tooltip={false}
                  disabled={i === order.length - 1}
                  onClick={() => move(i, i + 1)}
                />
                <GripVertical className="h-4 w-4 shrink-0 text-muted" aria-hidden />
              </li>
            );
          })}
        </ol>
      )}
    </div>
  );
}
