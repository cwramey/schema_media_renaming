import { useState } from 'react';
import { Link } from 'react-router-dom';
import { CircleAlert, RotateCw } from 'lucide-react';
import { useBulkItems, useDismissAllHome, useHome, useHomeAction, useRefreshHome, useSettings } from '@/api/hooks';
import type { HomeOut, NeedsYouCard } from '@/api/types';
import { formatNumber } from '@/lib/format';
import { useDocumentTitle } from '@/lib/hooks';
import { topicLink } from '@/lib/routes';
import { toast } from '@/lib/toast';
import { Breakable, Button, ConfirmDialog, ErrorState, Skeleton } from '@/components/ui';
import { PageHead, Screen } from '@/components/layout/Screen';
import { relativeDay } from '@/features/history/days';
import { clockSkew } from './countdown';
import { LibraryList } from './LibraryList';
import { NextDownload } from './NextDownload';
import { OnItsWay } from './OnItsWay';
import { AnsweredCard, QuestionCard } from './QuestionCard';
import type { Answer } from './questions';
import { cardName, headline, openQuestions, serviceLines } from './status';

/** Home: what waits for an answer, what is on its way, and what was added lately. */
export function HomePage() {
  const home = useHome({ poll: false }); // the menu keeps it fresh
  const data = home.data;
  const count = data ? openQuestions(data) : 0;
  const title = headline(count, !data?.needs_you.some((c) => c.kind !== 'item'));
  useDocumentTitle(count > 0 ? title : 'Home');

  if (!data) {
    return (
      <Screen>
        {home.isError ? (
          <ErrorState error={home.error} onRetry={() => void home.refetch()} title="Could not load Home" />
        ) : (
          <HomeSkeleton />
        )}
      </Screen>
    );
  }

  const moving = data.incoming.length + data.renaming.length;
  const calm = moving === 0 && data.needs_you.length === 0;
  return (
    <Screen className="gap-11">
      <div className="flex flex-col gap-5">
        <PageHead title={title} lead={lead(data, count, moving)} />
        {home.isError && (
          <p role="status" className="text-warning">
            Can’t reach Schema right now. This is the last update; trying again…
          </p>
        )}
        <Problems status={data.status} />
      </div>
      <Questions cards={data.needs_you} total={count} />
      {moving > 0 ? (
        // Countdowns tick on the server's clock (corrected for skew at fetch time).
        <OnItsWay data={data} skew={clockSkew(data.server_time, home.dataUpdatedAt)} actions={<CheckNow />} />
      ) : (
        calm && <NextDownload status={data.status} actions={<CheckNow />} />
      )}
      <LibraryList library={data.library} />
    </Screen>
  );
}

function lead(data: HomeOut, count: number, moving: number): string {
  if (count > 0) {
    const watching = data.status.watch.some((w) => w.enabled && w.status === 'watching');
    const files = data.needs_you.some((c) => c.kind === 'item');
    return [
      files && (count === 1 ? 'It stays in your downloads folder until you answer.' : 'These files stay in your downloads folder until you answer.'),
      watching ? 'Everything else is running by itself.' : !files && 'Have a look below.',
    ]
      .filter(Boolean)
      .join(' ');
  }
  if (moving > 0) return `Nothing needs you right now. Schema is taking care of ${moving === 1 ? '1 file' : `${formatNumber(moving)} files`}.`;
  const last = data.library.recent[0];
  return last
    ? `Nothing needs you right now. The last file, ${cardName(last)}, was added ${relativeDay(last.ts)}.`
    : 'Nothing needs you right now. New downloads show up here by themselves.';
}

/** Anything that keeps files from being handled, with the way to fix it. */
function Problems({ status }: { status: HomeOut['status'] }) {
  const problems = serviceLines(status).filter((l) => l.state === 'problem');
  if (problems.length === 0) return null;
  return (
    <ul className="flex flex-col gap-2">
      {problems.map((p) => (
        <li key={p.key} className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-2xl bg-tint-warning px-5 py-3">
          <CircleAlert className="h-5 w-5 shrink-0 text-warning" aria-hidden />
          <span className="min-w-0 flex-[1_1_220px] [overflow-wrap:anywhere]">
            <Breakable text={p.text} />
          </span>
          <Link to={topicLink(p.topic)} className="font-medium text-accent underline-offset-2 hover:underline">
            Open the setting
          </Link>
        </li>
      ))}
    </ul>
  );
}

/** Looks at the disk again: starts finished downloads, clears questions about files that are gone. */
function CheckNow() {
  const refresh = useRefreshHome();
  return (
    <Button
      variant="subtle"
      size="xl"
      loading={refresh.isPending}
      leftIcon={<RotateCw className="h-[18px] w-[18px]" aria-hidden />}
      onClick={() =>
        refresh.mutate(undefined, {
          onSuccess: ({ cleared, started }) => {
            const files = (n: number) => `${formatNumber(n)} file${n === 1 ? '' : 's'}`;
            if (started > 0) toast.success(`Started ${files(started)}`, { description: 'Found in your downloads folder.' });
            if (cleared > 0) toast.success(`Cleared ${files(cleared)}`, { description: 'They are no longer in your downloads folder.' });
            if (started === 0 && cleared === 0) toast.info('Nothing new in your downloads folder');
          },
        })
      }
    >
      Check now
    </Button>
  );
}

/* ------------------------------------------------------------------ questions */

const FIRST = 3;
const MORE = 10;

interface Answered {
  card: NeedsYouCard;
  answer: Answer;
  index: number;
  sending: boolean;
}

function Questions({ cards, total }: { cards: NeedsYouCard[]; total: number }) {
  const act = useHomeAction();
  const bulk = useBulkItems();
  const minConfidence = useSettings().data?.min_confidence;
  const [limit, setLimit] = useState(FIRST);
  const [answered, setAnswered] = useState<Answered[]>([]);

  const forget = (key: string) => setAnswered((list) => list.filter((a) => a.card.key !== key));

  const answerCard = (card: NeedsYouCard, answer: Answer, index: number) => {
    setAnswered((list) => [...list.filter((a) => a.card.key !== card.key), { card, answer, index, sending: true }]);
    act
      .mutateAsync({ key: card.key, action: answer.action, candidate_id: answer.candidateId })
      .then(
        (result) => {
          if (result.still_asking) {
            forget(card.key);
            toast.info('One more question about that file', { description: 'It is at the top of the list.' });
          } else setAnswered((list) => list.map((a) => (a.card.key === card.key ? { ...a, sending: false } : a)));
        },
        () => forget(card.key), // the question comes back, and the mutation shows why
      );
  };

  // An answer takes its question's place, until the same file has a new question.
  const waiting = cards.filter((c) => !answered.some((a) => a.sending && a.card.key === c.key));
  const shown: ({ card: NeedsYouCard } | { done: Answered })[] = waiting.slice(0, limit).map((card) => ({ card }));
  for (const a of answered) {
    if (a.answer.done && !waiting.some((c) => c.key === a.card.key)) shown.splice(Math.min(a.index, shown.length), 0, { done: a });
  }
  const hidden = waiting.length - Math.min(limit, waiting.length);
  if (shown.length === 0) return null;

  return (
    <section aria-label="Questions for you" className="flex flex-col gap-4">
      {shown.map((entry, index) => {
        if ('card' in entry) {
          return (
            <QuestionCard
              key={entry.card.key}
              card={entry.card}
              minConfidence={minConfidence}
              onAnswer={(answer) => answerCard(entry.card, answer, index)}
            />
          );
        }
        const { card, answer, sending } = entry.done;
        const itemId = card.item_id;
        return (
          <AnsweredCard
            key={card.key}
            text={answer.done ?? ''}
            onChange={
              answer.action === 'skip' && itemId !== null && !sending
                ? () => bulk.mutate({ item_ids: [itemId], action: 'review' }, { onSuccess: () => forget(card.key) })
                : undefined
            }
          />
        );
      })}
      {waiting.length > 1 && (
        <div className="flex flex-wrap items-center gap-2">
          {hidden > 0 && (
            <Button size="xl" onClick={() => setLimit((n) => n + MORE)}>
              Show {Math.min(hidden, MORE)} more
            </Button>
          )}
          <ClearAll count={total} />
          {hidden > 0 && <span className="text-[15px] text-muted">Newest first, {formatNumber(total)} in total.</span>}
        </div>
      )}
    </section>
  );
}

/** Clears every question at once (also the ones not shown) after a confirmation. */
function ClearAll({ count }: { count: number }) {
  const dismissAll = useDismissAllHome();
  const [confirm, setConfirm] = useState(false);
  return (
    <>
      <Button variant="subtle" size="xl" onClick={() => setConfirm(true)}>
        Clear all questions
      </Button>
      <ConfirmDialog
        open={confirm}
        onClose={() => setConfirm(false)}
        onConfirm={() =>
          dismissAll.mutate(undefined, {
            onSuccess: () => toast.success('All questions cleared'),
            onSettled: () => setConfirm(false),
          })
        }
        loading={dismissAll.isPending}
        title={count > 1 ? `Clear all ${formatNumber(count)} questions?` : 'Clear the questions?'}
        description="Schema stops asking about these files, including any not shown here. The files themselves are not moved or deleted."
        confirmLabel="Clear all"
      />
    </>
  );
}

/* ------------------------------------------------------------------ skeleton */

function HomeSkeleton() {
  return (
    <div className="flex flex-col gap-11" aria-busy="true" aria-label="Loading Home">
      <div className="flex flex-col gap-3">
        <Skeleton className="h-10 w-80 max-w-full" />
        <Skeleton className="h-5 w-[30rem] max-w-full" />
      </div>
      <Skeleton className="h-56 !rounded-2xl" />
      <div className="flex flex-col gap-4">
        <Skeleton className="h-7 w-56" />
        {[0, 1, 2].map((i) => (
          <Skeleton key={i} className="h-14" />
        ))}
      </div>
    </div>
  );
}
