import type { ReactNode } from 'react';
import { Check } from 'lucide-react';
import { useStartNow } from '@/api/hooks';
import type { HomeOut, IncomingFile, RenamingCard } from '@/api/types';
import { cn } from '@/lib/cn';
import { durationWords, formatBytes } from '@/lib/format';
import { useNow } from '@/lib/hooks';
import { Button } from '@/components/ui';
import { hasSettleWait, settleProgress } from './countdown';

const STEPS = ['Download', 'Wait', 'Find title', 'Move'] as const;
const DOWNLOAD = 0;
const WAIT = 1;
const FIND = 2;
const MOVE = 3;

/** Every file on the move, with where it is in the four steps. */
export function OnItsWay({ data, skew, actions }: { data: HomeOut; skew: number; actions?: ReactNode }) {
  return (
    <section aria-labelledby="on-its-way" className="flex flex-col gap-1.5">
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-1">
        <h2 id="on-its-way" className="text-2xl font-semibold">
          On its way
        </h2>
        {actions}
      </div>
      <p className="text-mid">Nothing to do here. Each file goes through these four steps by itself.</p>
      <ul>
        {data.renaming.map((r) => (
          <MovingRow key={r.item_id} card={r} />
        ))}
        {data.incoming.map((f) =>
          f.state === 'partial' || !hasSettleWait(f) ? (
            <Row
              key={`${f.folder_id}:${f.path}`}
              title={f.title_guess ?? f.name}
              says={`Still downloading${f.size > 0 ? `, ${formatBytes(f.size)} so far` : ''}.`}
              step={DOWNLOAD}
            />
          ) : (
            <WaitingRow key={`${f.folder_id}:${f.path}`} file={f} skew={skew} />
          ),
        )}
      </ul>
    </section>
  );
}

const MOVING: Record<RenamingCard['status'], [says: string, step: number]> = {
  matching: ['Schema is looking up the title.', FIND],
  matched: ['Schema knows what it is. It moves in a moment.', MOVE],
  approved: ['Schema knows what it is. It moves in a moment.', MOVE],
  executing: ['Moving to your library now.', MOVE],
};

function MovingRow({ card }: { card: RenamingCard }) {
  const [says, step] = MOVING[card.status];
  return <Row title={card.title} says={says} step={step} />;
}

/** Re-renders every second while the wait counts down. */
function WaitingRow({ file, skew }: { file: IncomingFile; skew: number }) {
  const start = useStartNow();
  const progress = settleProgress(file, useNow(1000) + skew);
  const title = file.title_guess ?? file.name;
  // `started` is 0 when the file is gone or the folder isn't being watched: nothing will happen.
  const starting = start.isPending || (start.data?.started ?? 0) > 0 || !progress || progress.due;
  return (
    <Row
      title={title}
      says={starting ? 'The download is finished. Schema is starting on it now.' : `The download is finished. Schema starts in ${durationWords(progress.remainingMs)}.`}
      step={starting ? FIND : WAIT}
      action={
        !starting && (
          <Button size="xl" aria-label={`Start ${title} now`} onClick={() => start.mutate({ folderId: file.folder_id, path: file.path })}>
            Start now
          </Button>
        )
      }
    />
  );
}

function Row({ title, says, step, action }: { title: string; says: string; step: number; action?: ReactNode }) {
  return (
    <li className="grid items-center gap-x-8 gap-y-[18px] border-b border-ink-800 py-5 lg:grid-cols-2">
      <div className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-2.5">
        <div className="min-w-0 flex-[1_1_220px]">
          <h3 className="text-lg font-semibold leading-6 [overflow-wrap:anywhere]">{title}</h3>
          <p className="text-mid">{says}</p>
        </div>
        {action}
      </div>
      <Track step={step} />
    </li>
  );
}

function Track({ step }: { step: number }) {
  return (
    <ol className="grid grid-cols-4" aria-label={`Step ${step + 1} of ${STEPS.length}: ${STEPS[step]}`}>
      {STEPS.map((name, i) => (
        <li
          key={name}
          aria-current={i === step ? 'step' : undefined}
          className={cn('relative flex flex-col items-center gap-1.5 text-sm', i === step ? 'font-semibold' : 'text-muted')}
        >
          {i > 0 && <span aria-hidden className={cn('absolute right-1/2 top-[11px] h-0.5 w-full', i <= step ? 'bg-btn' : 'bg-ink-800')} />}
          <span
            aria-hidden
            className={cn(
              'relative z-[1] grid h-6 w-6 place-items-center rounded-full border-2 text-btn-ink',
              i <= step ? 'border-btn' : 'border-ink-800',
              i < step ? 'bg-btn' : 'bg-ink-950',
            )}
          >
            {i < step && <Check className="h-3.5 w-3.5" strokeWidth={3} />}
          </span>
          {name}
        </li>
      ))}
    </ol>
  );
}
