import { useId, useState, type ReactNode } from 'react';
import { ArrowRight, Check, ChevronDown, CircleAlert, Minus, Undo2, type LucideIcon } from 'lucide-react';
import { useHomeAction, useUndoOperation, useUndoOperations } from '@/api/hooks';
import type { HistoryEntry, HistoryEntryType } from '@/api/types';
import { cn } from '@/lib/cn';
import { formatClock } from '@/lib/format';
import { itemLink } from '@/lib/routes';
import { toast } from '@/lib/toast';
import { undoReturnsFile, undoWords, undoneTitle } from '@/lib/words';
import { Breakable, Button, ButtonLink } from '@/components/ui';
import { commonPath, fixHint, storyOf, type HistoryLine } from './lines';

const LOOK: Record<HistoryEntryType, { icon: LucideIcon; className: string }> = {
  moved: { icon: Check, className: 'bg-tint-success text-success' },
  skipped: { icon: Minus, className: 'bg-ink-850 text-mid' },
  problem: { icon: CircleAlert, className: 'bg-tint-danger text-danger' },
  undone: { icon: Undo2, className: 'bg-tint-accent text-accent' },
};

/** One line of History. Opens to show what changed and why, with the way back. */
export function HistoryLineItem({ line }: { line: HistoryLine }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  const { icon: Icon, className } = LOOK[line.type];
  return (
    <li className="border-b border-ink-950 last:border-b-0">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        onClick={() => setOpen((o) => !o)}
        className="flex w-full items-center gap-4 px-5 py-4 text-left transition-colors hover:bg-ink-850/60 focus-visible:-outline-offset-2"
      >
        <span className={cn('grid h-10 w-10 shrink-0 place-items-center rounded-full', className)} aria-hidden>
          <Icon className="h-5 w-5" />
        </span>
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="text-[17px] font-semibold leading-6 [overflow-wrap:anywhere]">{line.title}</span>
          <span className="text-[15px] text-mid [overflow-wrap:anywhere]">
            {line.sub}
            <span className="sm:hidden">, {formatClock(line.ts)}</span>
          </span>
        </span>
        <span className="hidden shrink-0 text-[15px] text-muted sm:block">{formatClock(line.ts)}</span>
        <ChevronDown className={cn('h-5 w-5 shrink-0 text-mid transition-transform', open && 'rotate-180')} aria-hidden />
      </button>
      {open && (
        <div id={id} className="flex flex-col gap-6 px-5 pb-6 pt-1 md:pl-[76px]">
          <Details line={line} />
        </div>
      )}
    </li>
  );
}

function Details({ line }: { line: HistoryLine }) {
  const { entries, type } = line;
  const e = entries[0];
  const undoable = entries.filter((x) => x.can_undo && x.operation_id !== null);
  const story = storyOf(line);
  return (
    <>
      <BeforeAfter line={line} />
      {entries.length > 1 && <Episodes entries={entries} />}
      <div className="flex flex-col gap-2.5">
        <h3 className="font-semibold">What happened</h3>
        <ol className="flex flex-col">
          {story.map((step, i) => (
            <li key={i} className="relative flex gap-3.5 pb-3 last:pb-0">
              <span aria-hidden className="mt-1.5 h-3 w-3 shrink-0 rounded-full border-2 border-accent" />
              {i < story.length - 1 && <span aria-hidden className="absolute -bottom-1 left-[5px] top-5 w-0.5 bg-ink-800" />}
              <span className="w-[74px] shrink-0 text-muted">{formatClock(step.ts)}</span>
              <span className="min-w-0 [overflow-wrap:anywhere]">{step.text}</span>
            </li>
          ))}
        </ol>
      </div>
      {undoable.length > 0 && <UndoLine line={line} undoable={undoable} />}
      {type !== 'moved' && entries.length === 1 && <FixLine entry={e} />}
    </>
  );
}

/* ------------------------------------------------------------------ before and after */

function BeforeAfter({ line: { entries, type } }: { line: HistoryLine }) {
  const from = commonPath(entries.map((e) => e.source));
  const to = commonPath(entries.map((e) => e.destination ?? ''));
  if (type === 'moved' && to) {
    return (
      <Pair>
        <PathBox label="Before" path={from} />
        <PathBox label="Now, in your library" path={to} now />
      </Pair>
    );
  }
  if (type === 'undone' && to) {
    return (
      <Pair>
        <PathBox label="It was here in your library" path={to} />
        <PathBox label={undoReturnsFile(entries[0].mode) ? 'It is back here' : 'The download is still here'} path={from} now />
      </Pair>
    );
  }
  return <PathBox label={type === 'problem' ? 'The file' : 'It is still here'} path={from} />;
}

function Pair({ children }: { children: [ReactNode, ReactNode] }) {
  return (
    <div className="flex flex-wrap items-stretch gap-3">
      {children[0]}
      <ArrowRight className="hidden h-6 w-6 self-center text-accent lg:block" aria-hidden />
      {children[1]}
    </div>
  );
}

function PathBox({ label, path, now }: { label: string; path: string; now?: boolean }) {
  return (
    <div className={cn('flex min-w-0 flex-[1_1_280px] flex-col gap-1.5 rounded-xl px-[18px] py-4', now ? 'bg-tint-accent' : 'bg-ink-950')}>
      <span className={cn('text-sm', now ? 'text-mid' : 'text-muted')}>{label}</span>
      <span className={cn('font-mono text-sm leading-[1.55] [overflow-wrap:anywhere]', !now && 'text-mid')}>
        <Breakable text={path} />
      </span>
    </div>
  );
}

/* ------------------------------------------------------------------ episodes */

function Episodes({ entries }: { entries: HistoryEntry[] }) {
  const sorted = [...entries].sort((a, b) => (a.episode ?? 0) - (b.episode ?? 0));
  return (
    <div>
      <h3 className="font-semibold">Episodes</h3>
      <ul>
        {sorted.map((e) => (
          <EpisodeRow key={e.key} entry={e} />
        ))}
      </ul>
    </div>
  );
}

function EpisodeRow({ entry: e }: { entry: HistoryEntry }) {
  const undo = useUndoOperation();
  const { addAgain, adding } = useAddAgain();
  const name = `Episode ${e.episode}`;
  const file = (e.type === 'undone' ? e.source : (e.destination ?? e.source)).split(/[\\/]/).pop();
  return (
    <li className="flex flex-wrap items-center gap-x-4 gap-y-1 border-b border-ink-800 py-1.5">
      <span className="w-[88px] shrink-0 font-medium">{name}</span>
      <span className="min-w-0 flex-[1_1_240px] font-mono text-sm text-mid [overflow-wrap:anywhere]">{file}</span>
      {e.can_undo && e.operation_id !== null ? (
        <Button
          size="xl"
          variant="subtle"
          loading={undo.isPending}
          aria-label={`Undo ${name.toLowerCase()}`}
          onClick={() =>
            e.operation_id !== null &&
            undo.mutate(e.operation_id, {
              onSuccess: () => toast.success(undoneTitle(name, e.mode), { description: 'You can add it again from the line at the top of History.' }),
            })
          }
        >
          Undo
        </Button>
      ) : e.can_add ? (
        <Button size="xl" variant="subtle" loading={adding} aria-label={`Add ${name.toLowerCase()} again`} onClick={() => addAgain(e)}>
          Add again
        </Button>
      ) : null}
    </li>
  );
}

/* ------------------------------------------------------------------ undo, add again, try again */

function UndoLine({ line, undoable }: { line: HistoryLine; undoable: HistoryEntry[] }) {
  const one = useUndoOperation();
  const all = useUndoOperations();
  const [asking, setAsking] = useState(false);
  const many = undoable.length > 1;
  const busy = one.isPending || all.isPending;
  const undo = () => {
    const ids = undoable.map((e) => e.operation_id).filter((id): id is number => id !== null);
    const done = (title: string) => ({
      onSuccess: () => toast.success(title, { description: 'You can add it again from the line at the top of History.' }),
      onSettled: () => setAsking(false),
    });
    if (many) all.mutate(ids, done(`Undoing ${ids.length} files`));
    else one.mutate(ids[0], done(undoneTitle(line.name, undoable[0].mode)));
  };

  if (!asking) {
    return (
      <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
        <Button
          size="xl"
          aria-label={many ? undefined : `Undo ${line.name}`}
          leftIcon={<Undo2 className="h-[18px] w-[18px]" aria-hidden />}
          onClick={() => setAsking(true)}
        >
          {many ? `Undo all ${undoable.length} episodes` : 'Undo'}
        </Button>
        <span className="min-w-0 flex-[1_1_280px] text-[15px] text-mid">{undoWords(undoable)}</span>
      </div>
    );
  }
  return (
    <div role="status" className="flex flex-wrap items-center gap-x-5 gap-y-3 rounded-xl bg-tint-warning px-[18px] py-4">
      <span className="min-w-0 flex-[1_1_280px]">
        <strong className="font-semibold">Undo {many ? `all ${undoable.length}` : 'this'}?</strong> {undoWords(undoable)}
      </span>
      <span className="flex flex-wrap gap-2">
        <Button size="xl" variant="primary" loading={busy} onClick={undo} autoFocus>
          Yes, undo {many ? 'them' : 'it'}
        </Button>
        <Button size="xl" variant="subtle" disabled={busy} onClick={() => setAsking(false)}>
          Cancel
        </Button>
      </span>
    </div>
  );
}

function useAddAgain() {
  const act = useHomeAction();
  const addAgain = (e: HistoryEntry) =>
    act.mutate(
      { key: `item:${e.item_id}`, action: 'retry' },
      {
        onSuccess: (result) =>
          result.still_asking
            ? toast.info('Schema has a question about this file', { description: 'Answer it on Home.' })
            : toast.success('Schema is adding the file', { description: 'It shows up in History when it is done.' }),
      },
    );
  return { addAgain, adding: act.isPending };
}

function FixLine({ entry: e }: { entry: HistoryEntry }) {
  const { addAgain, adding } = useAddAgain();
  // An old failed move whose file was handled since ("op:") has nothing left to try.
  const again = e.item_id !== null && (e.can_add || (e.can_fix && e.key.startsWith('item:')));
  const details = e.can_fix && e.job_id !== null;
  if (!again && !details) return null;
  return (
    <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
      {again && (
        <Button size="xl" variant="primary" loading={adding} onClick={() => addAgain(e)}>
          {e.type === 'problem' ? 'Try again' : e.type === 'undone' ? 'Add it again' : 'Add it anyway'}
        </Button>
      )}
      {again && <span className="min-w-0 flex-[1_1_280px] text-[15px] text-mid">{fixHint(e)}</span>}
      {details && e.job_id !== null && (
        <ButtonLink to={itemLink(e.job_id, e.item_id)} size="xl" variant={again ? 'subtle' : 'secondary'}>
          See all the details
        </ButtonLink>
      )}
    </div>
  );
}
