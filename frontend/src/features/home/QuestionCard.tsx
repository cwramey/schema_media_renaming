import { useMemo, useState, type ReactNode } from 'react';
import { Check, CircleHelp, Search } from 'lucide-react';
import { useHomeCompare } from '@/api/hooks';
import type { FileFacts, NeedsYouCard } from '@/api/types';
import { cn } from '@/lib/cn';
import { formatBytes } from '@/lib/format';
import { itemLink } from '@/lib/routes';
import { Button, ButtonLink, Skeleton } from '@/components/ui';
import { Poster } from '@/components/ui/Poster';
import { FindTitleDialog } from './FindTitleDialog';
import { optionTexts, questionFor, type Answer } from './questions';

export const pickClass =
  'w-full rounded-xl border border-ink-800 text-left transition-colors hover:border-accent disabled:cursor-not-allowed disabled:opacity-60';

/** One thing Schema needs to know, with its answers as big buttons. */
export function QuestionCard({
  card,
  minConfidence,
  onAnswer,
}: {
  card: NeedsYouCard;
  minConfidence: number | undefined;
  onAnswer: (answer: Answer) => void;
}) {
  const [searching, setSearching] = useState(false);
  const q = questionFor(card, minConfidence);

  const file = q.file && (
    <p className="rounded-[10px] bg-ink-950 px-3.5 py-2.5 font-mono text-sm leading-[1.55] [overflow-wrap:anywhere]">{q.file}</p>
  );
  // Nothing to choose from: finding the title is the way on.
  const mustSearch = q.type === 'match' && card.options.length === 0 && q.answers[0].action === 'skip';
  const more = (
    <>
      {q.canSearch && card.item_id !== null && (
        <Button variant={mustSearch ? 'primary' : 'subtle'} size="xl" leftIcon={<Search className="h-[18px] w-[18px]" aria-hidden />} onClick={() => setSearching(true)}>
          {card.options.length > 0 || card.can_add ? 'Search for another title' : 'Search for the title'}
        </Button>
      )}
      {searching && card.item_id !== null && (
        <FindTitleDialog
          itemId={card.item_id}
          media={card.media}
          detailsLink={card.job_id !== null ? itemLink(card.job_id, card.item_id) : null}
          onClose={() => setSearching(false)}
          onPick={(answer) => {
            setSearching(false);
            onAnswer(answer);
          }}
        />
      )}
    </>
  );

  if (q.type === 'match' && card.options.length > 0) {
    return (
      <Shell>
        <div className="grid gap-x-9 gap-y-6 lg:grid-cols-2">
          <div className="flex min-w-0 flex-col gap-3.5">
            <Heading>{q.title}</Heading>
            {file}
            <p className="text-mid">{q.why}</p>
          </div>
          <div className="flex min-w-0 flex-col gap-2.5">
            <Options card={card} onAnswer={onAnswer} />
            <div className="flex flex-wrap gap-1">
              {q.answers.map((a) => (
                <Button key={a.action} size="xl" variant={a.action === 'skip' ? 'subtle' : 'secondary'} onClick={() => onAnswer(a)}>
                  {a.label}
                </Button>
              ))}
              {more}
            </div>
          </div>
        </div>
      </Shell>
    );
  }

  return (
    <Shell>
      <Heading>{q.title}</Heading>
      {q.type === 'copies' ? <Copies card={card} answers={q.answers} onAnswer={onAnswer} /> : file}
      {q.why && <p className="-mt-1 text-mid [overflow-wrap:anywhere]">{q.why}</p>}
      <div className="flex flex-wrap gap-2">
        {mustSearch && more}
        {q.type !== 'copies' &&
          q.answers.map((a, i) => (
            <Button key={a.action} size="xl" variant={i === 0 && !mustSearch ? 'primary' : 'secondary'} onClick={() => onAnswer(a)}>
              {a.label}
            </Button>
          ))}
        {!mustSearch && more}
        {q.type === 'simple' && !q.canSearch && card.kind === 'item' && card.job_id !== null && card.primary?.action !== 'dismiss' && (
          <ButtonLink to={itemLink(card.job_id, card.item_id)} variant="subtle" size="xl">
            See the details
          </ButtonLink>
        )}
      </div>
    </Shell>
  );
}

function Shell({ children }: { children: ReactNode }) {
  return <article className="flex min-w-0 flex-col gap-[18px] rounded-2xl bg-ink-900 p-5 sm:p-7">{children}</article>;
}

function Heading({ children }: { children: ReactNode }) {
  return (
    <div className="flex items-center gap-3">
      <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-tint-warning text-warning" aria-hidden>
        <CircleHelp className="h-[22px] w-[22px]" />
      </span>
      <h2 className="min-w-0 text-[22px] font-semibold leading-[1.2] [overflow-wrap:anywhere] sm:text-[25px]">{children}</h2>
    </div>
  );
}

/* ------------------------------------------------------------------ which title? */

function Options({ card, onAnswer }: { card: NeedsYouCard; onAnswer: (a: Answer) => void }) {
  const options = useMemo(() => optionTexts(card.options), [card.options]);
  return (
    <>
      {options.map((o, i) => {
        const source = card.options.find((x) => x.id === o.id);
        return (
          <button
            key={o.id}
            type="button"
            className={cn(pickClass, 'flex flex-wrap items-center gap-x-4 gap-y-3 py-3 pl-3 pr-4')}
            onClick={() => onAnswer({ label: 'This one', action: 'pick', candidateId: o.id, done: o.done })}
          >
            <Poster url={source?.poster_url ?? null} kind={source?.kind ?? card.media} width={56} className="rounded-md" />
            <span className="flex min-w-0 flex-[1_1_140px] flex-col gap-0.5">
              <strong className="text-lg font-semibold leading-6 [overflow-wrap:anywhere]">{o.title}</strong>
              <span className="text-mid">{o.says}</span>
            </span>
            <PickLabel main={i === 0}>This one</PickLabel>
          </button>
        );
      })}
    </>
  );
}

/** Looks like a button; the whole card around it is the button. */
export function PickLabel({ main, children }: { main?: boolean; children: ReactNode }) {
  return (
    <span
      className={cn(
        'inline-flex min-h-11 flex-none items-center rounded-[10px] border px-4 py-2',
        main ? 'border-btn bg-btn font-semibold text-btn-ink' : 'border-ink-800 bg-ink-850 font-medium',
      )}
    >
      {children}
    </span>
  );
}

/* ------------------------------------------------------------------ which copy? */

const resolutionName = (r: string) => (r === '2160p' ? '4K' : r);

function factsText(f: FileFacts | null | undefined): string {
  if (!f) return '';
  return [f.resolution && resolutionName(f.resolution) + (f.hdr ? ' HDR' : ''), formatBytes(f.size)].filter(Boolean).join(', ');
}

function Copies({ card, answers, onAnswer }: { card: NeedsYouCard; answers: Answer[]; onAnswer: (a: Answer) => void }) {
  const { data, isPending } = useHomeCompare(card.item_id);
  const both = data?.existing && data.incoming ? `${formatBytes(data.existing.size + data.incoming.size)} together` : '';
  const [keep, replace, keepBoth] = answers;
  const cards = [
    {
      answer: keep,
      title: 'The one you have',
      facts: factsText(data?.existing),
      then: 'Your library stays as it is, and the new file stays where it is.',
    },
    {
      answer: replace,
      title: 'The new one',
      facts: factsText(data?.incoming),
      then: 'It replaces your copy. The old one goes to the trash, so you can still undo this.',
    },
    { answer: keepBoth, title: 'Both of them', facts: both, then: 'The new one is saved next to yours, with a number added to its name.' },
  ];
  return (
    <>
      <p className="text-mid [overflow-wrap:anywhere]">
        The new file is <span className="font-mono text-sm text-ice-100">{card.title}</span>
      </p>
      <div className="grid gap-3 md:grid-cols-3">
        {cards.map((c) => (
          <button
            key={c.title}
            type="button"
            className={cn(pickClass, 'flex flex-col items-start gap-1 px-[18px] pb-[18px] pt-4')}
            onClick={() => onAnswer(c.answer)}
          >
            <strong className="text-lg font-semibold leading-6">{c.title}</strong>
            {isPending ? <Skeleton className="my-1 h-4 w-28" /> : c.facts && <span>{c.facts}</span>}
            <span className="mb-3 mt-1.5 flex-1 text-[15px] leading-[1.45] text-mid">{c.then}</span>
            <PickLabel>{c.answer.label}</PickLabel>
          </button>
        ))}
      </div>
    </>
  );
}

/* ------------------------------------------------------------------ answered */

/** Takes the place of a question once it is answered. */
export function AnsweredCard({ text, onChange }: { text: string; onChange?: () => void }) {
  return (
    <div role="status" className="flex flex-wrap items-center gap-3 rounded-2xl bg-tint-success px-5 py-4">
      <Check className="h-[22px] w-[22px] shrink-0 text-success" aria-hidden />
      <span className="min-w-0 flex-[1_1_260px] [overflow-wrap:anywhere]">{text}</span>
      {onChange && (
        <Button variant="subtle" size="xl" onClick={onChange}>
          Change answer
        </Button>
      )}
    </div>
  );
}
