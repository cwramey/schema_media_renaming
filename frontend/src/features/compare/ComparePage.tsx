import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { Check, CircleAlert, Copy, ImagePlus } from 'lucide-react';
import { errorMessage, isApiError } from '@/api/client';
import { useRankReleases } from '@/api/hooks';
import type { RankedRelease, ReleaseGrade, ReleaseRanking } from '@/api/types';
import { cn } from '@/lib/cn';
import { useCopy, useDocumentTitle } from '@/lib/hooks';
import { Breakable, Button, Skeleton, controlBase } from '@/components/ui';
import { PageHead, Screen } from '@/components/layout/Screen';
import { GRADE_TONE, GRADE_WORD, USE_NAME, isLink, lengthWords, picks, sizeGrade, sizeWords, type PickedRelease, type Use } from './grades';
import { isImage, readImage } from './readImage';

const LINK_HELP =
  'Schema can’t open links: sites like these only let a person’s browser in. Copy the list from the page, or paste a screenshot of it.';

const firstImage = (data: DataTransfer | null) => [...(data?.files ?? [])].find(isImage);

/** Compare: paste a list of releases (or a picture of one) and see which copy to get. */
export default function ComparePage() {
  useDocumentTitle('Compare');
  const [text, setText] = useState('');
  const [minutes, setMinutes] = useState<number | null>(null);
  const [reading, setReading] = useState(false);
  const [fromPicture, setFromPicture] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const rank = useRankReleases();
  const boxId = useId();
  const problemId = useId();
  const fileInput = useRef<HTMLInputElement>(null);
  const answer = useRef<HTMLDivElement>(null);
  const toAnswer = useRef(false);
  const latest = useRef(0); // a second picture replaces the one still being read

  const compare = (list: string, length: number | null) => {
    setProblem(null);
    toAnswer.current = true;
    if (isLink(list)) {
      rank.reset();
      setProblem(LINK_HELP);
      return;
    }
    if (list.trim()) rank.mutate({ text: list, runtime_minutes: length });
  };

  const takeList = (list: string, picture: boolean) => {
    setText(list);
    setFromPicture(picture);
    setMinutes(null); // the length belongs to the previous film
    compare(list, null);
  };

  const takePicture = async (image: Blob) => {
    const turn = ++latest.current;
    setProblem(null);
    setReading(true);
    rank.reset();
    try {
      const list = await readImage(image);
      if (turn !== latest.current) return;
      if (list.trim()) takeList(list, true);
      else setProblem('There is no text Schema can read in that picture. A sharper or larger screenshot may work.');
    } catch {
      if (turn === latest.current) setProblem('Schema could not read that picture. Copy the list as text instead.');
    } finally {
      if (turn === latest.current) setReading(false);
    }
  };

  // Ctrl+V works anywhere on the page: a picture is read, a list goes into the empty box.
  const onPaste = useRef<(e: ClipboardEvent) => void>(() => undefined);
  onPaste.current = (e) => {
    const pasted = e.clipboardData?.getData('text/plain') ?? '';
    const image = firstImage(e.clipboardData);
    if (!pasted.trim() && image) {
      e.preventDefault();
      void takePicture(image);
      return;
    }
    const target = e.target as HTMLElement | null;
    const elsewhere = target?.id !== boxId && !!target?.closest('input, textarea, [role="dialog"]');
    if (pasted.trim() && !elsewhere && !text.trim()) {
      e.preventDefault();
      takeList(pasted, false);
    }
  };
  useEffect(() => {
    const listener = (e: ClipboardEvent) => onPaste.current(e);
    window.addEventListener('paste', listener);
    return () => window.removeEventListener('paste', listener);
  }, []);

  // The answer starts below the list: bring it into view.
  useEffect(() => {
    if (!rank.data || !toAnswer.current) return;
    toAnswer.current = false;
    answer.current?.scrollIntoView({ block: 'start' });
  }, [rank.data]);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    compare(text, minutes);
  };

  const failure = rank.isError
    ? isApiError(rank.error) && rank.error.isValidation
      ? 'Schema sees no releases in that text. Each one needs its full name, such as Film.2020.1080p.WEB.H264-GROUP.'
      : errorMessage(rank.error)
    : null;
  const message = problem ?? failure;

  return (
    <Screen className="gap-8">
      <PageHead
        title="Which one should I get?"
        lead="Paste a list of releases, or a screenshot of one. Schema looks at picture, sound and size, and tells you which copy to get."
      />

      <form
        onSubmit={submit}
        className="flex flex-col gap-3"
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          const image = firstImage(e.dataTransfer);
          if (!image) return;
          e.preventDefault();
          void takePicture(image);
        }}
      >
        <label htmlFor={boxId} className="text-base font-medium">
          The list
        </label>
        <textarea
          id={boxId}
          value={text}
          onChange={(e) => setText(e.target.value)}
          rows={text ? 8 : 5}
          spellCheck={false}
          aria-describedby={message ? problemId : undefined}
          placeholder="Press Ctrl+V to paste names with their sizes, or a screenshot"
          className={cn(controlBase, 'min-h-[120px] rounded-[10px] px-3.5 py-3 font-mono text-sm leading-6')}
        />
        <div className="flex flex-wrap items-center gap-2">
          <Button type="submit" variant="primary" size="xl" loading={rank.isPending} disabled={!text.trim() || reading}>
            Compare
          </Button>
          <Button
            size="xl"
            loading={reading}
            leftIcon={<ImagePlus className="h-[18px] w-[18px]" aria-hidden />}
            onClick={() => fileInput.current?.click()}
          >
            {reading ? 'Reading your picture' : 'Choose a picture'}
          </Button>
          {text && !reading && (
            <Button
              variant="subtle"
              size="xl"
              onClick={() => {
                setText('');
                setMinutes(null);
                setFromPicture(false);
                setProblem(null);
                rank.reset();
              }}
            >
              Start over
            </Button>
          )}
          <input
            ref={fileInput}
            type="file"
            accept="image/*"
            className="hidden"
            aria-label="Picture of a list"
            onChange={(e) => {
              const image = e.target.files?.[0];
              e.target.value = '';
              if (image) void takePicture(image);
            }}
          />
        </div>
        {message && (
          <p id={problemId} role="alert" className="flex items-start gap-3 rounded-2xl bg-tint-warning px-5 py-3">
            <CircleAlert className="mt-0.5 h-5 w-5 shrink-0 text-warning" aria-hidden />
            <span className="min-w-0">{message}</span>
          </p>
        )}
      </form>

      <div ref={answer} aria-live="polite" aria-busy={rank.isPending || reading} className="flex scroll-mt-6 flex-col gap-10 empty:hidden">
        {rank.data ? (
          <Result
            ranking={rank.data}
            busy={rank.isPending}
            fromPicture={fromPicture}
            onLength={(value) => {
              setMinutes(value);
              compare(text, value);
              toAnswer.current = false; // already looking at it
            }}
          />
        ) : (
          rank.isPending && (
            <div className="flex flex-col gap-4">
              <Skeleton className="h-64 !rounded-2xl" />
              <Skeleton className="h-56 !rounded-2xl" />
            </div>
          )
        )}
      </div>

      <HowItPicks />
    </Screen>
  );
}

/* ------------------------------------------------------------------ the answer */

function Result({
  ranking,
  busy,
  fromPicture,
  onLength,
}: {
  ranking: ReleaseRanking;
  busy: boolean;
  fromPicture: boolean;
  onLength: (minutes: number | null) => void;
}) {
  const cards = picks(ranking);
  const count = ranking.releases.length;
  return (
    <>
      <section aria-labelledby="pick-title" className="flex flex-col gap-4">
        <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
          <h2 id="pick-title" className="text-2xl font-semibold">
            {ranking.title ?? 'Your list'}
            {ranking.year && <span className="font-normal text-muted"> ({ranking.year})</span>}
          </h2>
          {ranking.runtime_minutes !== null && <Length ranking={ranking} busy={busy} onLength={onLength} />}
        </div>
        {ranking.runtime_from === 'assumed' && ranking.runtime_minutes !== null && (
          <p className="text-mid">
            Schema doesn’t know how long this film is, so it counts with {lengthWords(ranking.runtime_minutes)}. The length decides whether a
            small 4K file is good enough: fill it in if you know it.
          </p>
        )}
        {cards.length > 0 ? (
          cards.map((p) => <PickCard key={p.use} pick={p} />)
        ) : (
          <p className="rounded-2xl bg-tint-warning px-5 py-4">
            {count === 1 ? 'This release has a problem' : `All ${count} releases have a problem`}, so there is nothing to recommend.
          </p>
        )}
      </section>
      <AllReleases ranking={ranking} fromPicture={fromPicture} />
    </>
  );
}

function Length({ ranking, busy, onLength }: { ranking: ReleaseRanking; busy: boolean; onLength: (minutes: number | null) => void }) {
  const id = useId();
  const known = ranking.runtime_from === 'assumed' ? '' : String(ranking.runtime_minutes ?? '');
  const [value, setValue] = useState(known);
  useEffect(() => setValue(known), [known]);
  const typed = Number(value);
  const valid = value === '' || (Number.isInteger(typed) && typed >= 1 && typed <= 1000);
  return (
    <form
      className="flex items-center gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        if (valid && value !== known) onLength(value === '' ? null : typed);
      }}
    >
      <label htmlFor={id} className="text-mid">
        Film length
      </label>
      <input
        id={id}
        type="number"
        inputMode="numeric"
        min={1}
        max={1000}
        value={value}
        aria-invalid={!valid || undefined}
        onChange={(e) => setValue(e.target.value)}
        className={cn(controlBase, 'tabular h-11 !w-20 rounded-[10px] px-3 text-base')}
      />
      <span className="text-mid">min</span>
      {value !== known && (
        <Button type="submit" size="xl" loading={busy} disabled={!valid}>
          Use this
        </Button>
      )}
    </form>
  );
}

function PickCard({ pick }: { pick: PickedRelease }) {
  const { release, use, fits, top, title, lead, aside } = pick;
  const [copied, copy] = useCopy();
  const size = sizeGrade(release, use);
  return (
    <article className={cn('flex min-w-0 flex-col gap-4 rounded-2xl border-2 bg-ink-900 p-5 nav:p-6', top ? 'border-btn' : 'border-transparent')}>
      <header className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <h3 className={cn('font-semibold', top ? 'text-2xl' : 'text-lg')}>{title}</h3>
        {top && <span className="rounded-full bg-btn px-3 py-0.5 text-sm font-semibold text-btn-ink">Top choice</span>}
        <span className="text-[15px] text-muted">{lead}</span>
      </header>
      <p className={cn('font-mono [overflow-wrap:anywhere]', top ? 'text-lg leading-7' : 'text-[15px] leading-6')}>
        <Breakable text={release.name} />
      </p>
      {!fits && <p className="rounded-[10px] bg-tint-warning px-3.5 py-2.5">Nothing in this list fits completely. This one comes closest.</p>}
      <dl className="grid gap-x-6 gap-y-3 md:grid-cols-3">
        <Reason name="Picture" grade={release.picture} />
        <Reason name="Sound" grade={release.sound} />
        {size && <Reason name="Size" grade={size} />}
        {!size && release.size_gb !== null && (
          <div className={reasonClass}>
            <dt className="text-muted">Size</dt>
            <dd className="font-medium">{sizeWords(release.size_gb)}</dd>
          </div>
        )}
      </dl>
      {release.notes.map((note) => (
        <p key={note} className="flex items-start gap-2.5 text-mid">
          <CircleAlert className="mt-0.5 h-[18px] w-[18px] shrink-0 text-warning" aria-hidden />
          {note}
        </p>
      ))}
      {aside && <p className="text-mid">{aside}</p>}
      <Button
        variant={top ? 'primary' : 'secondary'}
        size="xl"
        className="self-start"
        leftIcon={copied ? <Check className="h-[18px] w-[18px]" aria-hidden /> : <Copy className="h-[18px] w-[18px]" aria-hidden />}
        onClick={() => void copy(release.name)}
      >
        {copied ? 'Copied' : 'Copy the name'}
      </Button>
    </article>
  );
}

/** Name beside the text on a phone, above it where the three reasons stand next to each other. */
const reasonClass = 'grid min-w-0 grid-cols-[72px_minmax(0,1fr)] content-start gap-x-3 md:grid-cols-1';

function Reason({ name, grade }: { name: string; grade: ReleaseGrade }) {
  return (
    <div className={reasonClass}>
      <dt className="text-muted">{name}</dt>
      <dd className="flex min-w-0 flex-col">
        <span className="font-medium">
          {grade.label} <span className={cn('font-semibold', GRADE_TONE[grade.grade])}>· {GRADE_WORD[grade.grade]}</span>
        </span>
        <span className="text-[15px] text-mid">{grade.note}</span>
      </dd>
    </div>
  );
}

/* ------------------------------------------------------------------ the whole list */

const USES: Use[] = ['quality', 'quality_plus'];

function AllReleases({ ranking, fromPicture }: { ranking: ReleaseRanking; fromPicture: boolean }) {
  const [use, setUse] = useState<Use>('quality');
  const byId = new Map(ranking.releases.map((r) => [r.id, r]));
  const ordered = ranking[use].order.flatMap((id) => byId.get(id) ?? []);
  if (ordered.length < 2) return null;
  return (
    <section aria-labelledby="all-title" className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="all-title" className="text-xl font-semibold">
          All {ordered.length}, best first
        </h2>
        {!ranking.episodic && (
          <div role="group" aria-label="Order" className="flex flex-wrap gap-1.5">
            {USES.map((u) => (
              <button
                key={u}
                type="button"
                aria-pressed={u === use}
                onClick={() => setUse(u)}
                className={cn(
                  'min-h-11 rounded-full border px-4 py-2 transition-colors',
                  u === use ? 'border-btn bg-btn font-semibold text-btn-ink' : 'border-ink-800 bg-ink-850 font-medium hover:border-muted',
                )}
              >
                {USE_NAME[u]}
              </button>
            ))}
          </div>
        )}
      </div>
      {fromPicture && (
        <p className="text-mid">
          Schema read these from your picture. If a size looks wrong, such as 21 GB for 2.1 GB, correct it in the list at the top and compare
          again.
        </p>
      )}
      <ol className="overflow-hidden rounded-2xl bg-ink-900">
        {ordered.map((r, i) => (
          <ReleaseRow key={r.id} place={i + 1} release={r} use={use} />
        ))}
      </ol>
    </section>
  );
}

function ReleaseRow({ place, release, use }: { place: number; release: RankedRelease; use: Use }) {
  const size = sizeGrade(release, use);
  return (
    <li className="flex gap-4 border-b border-ink-950 px-5 py-4 last:border-b-0">
      <span className="tabular w-6 shrink-0 pt-px text-right text-muted">{place}</span>
      <div className="flex min-w-0 flex-1 flex-col gap-1.5">
        <span className={cn('font-mono text-sm leading-6 [overflow-wrap:anywhere]', release.problem && 'text-muted')}>
          <Breakable text={release.name} />
        </span>
        {release.problem ? (
          <span className="text-[15px] text-warning">{release.problem}</span>
        ) : (
          <dl className="grid gap-x-5 gap-y-1 text-[15px] sm:grid-cols-[1.4fr_1.2fr_1fr]">
            <Cell name="Picture" grade={release.picture} />
            <Cell name="Sound" grade={release.sound} />
            {size ? (
              <Cell name="Size" grade={size} />
            ) : (
              <div>
                <dt className="sr-only">Size</dt>
                <dd>{sizeWords(release.size_gb)}</dd>
              </div>
            )}
          </dl>
        )}
      </div>
    </li>
  );
}

function Cell({ name, grade }: { name: string; grade: ReleaseGrade }) {
  return (
    <div className="min-w-0" title={grade.note}>
      <dt className="sr-only">{name}</dt>
      <dd className="[overflow-wrap:anywhere]">
        <span className="text-mid">{grade.label}</span> <span className={cn('font-medium', GRADE_TONE[grade.grade])}>{GRADE_WORD[grade.grade]}</span>
      </dd>
    </div>
  );
}

/* ------------------------------------------------------------------ the rules */

const RULES: { name: string; lines: string[] }[] = [
  {
    name: 'Picture',
    lines: [
      'Best: HEVC in 10-bit with Dolby Vision Profile 8.',
      'Good: HEVC in 10-bit with HDR10 or HDR10+.',
      'Okay: 1080p without HDR, 10-bit before the rest.',
      'Skip: 4K without HDR, or 4K in H.264.',
    ],
  },
  {
    name: 'Sound',
    lines: [
      'Best: DD+ 5.1 with Atmos.',
      'Good: DD+ 5.1, then AC-3 5.1.',
      'Okay: DTS or DTS-HD MA. Last resort: AAC.',
      'Skip: TrueHD with no AC-3 or DD+ beside it.',
    ],
  },
  {
    name: 'Size',
    lines: [
      'Quality: about 7 GB, 9 at most. 4K HDR needs 4 GB for each hour, so 7 GB is enough up to 1 h 45. Longer films are better in 1080p 10-bit.',
      'Quality+: 4K HDR at 12–20 GB.',
    ],
  },
  {
    name: 'Never',
    lines: ['Cinema recordings, screeners, 3D, another film with the same name, or a copy in only a language you don’t use.'],
  },
];

function HowItPicks() {
  return (
    <details className="group rounded-2xl bg-ink-900 px-5 py-4">
      <summary className="cursor-pointer font-medium">How Schema picks</summary>
      <dl className="mt-4 grid gap-x-8 gap-y-5 md:grid-cols-2">
        {RULES.map((rule) => (
          <div key={rule.name}>
            <dt className="mb-1 font-semibold">{rule.name}</dt>
            {rule.lines.map((line) => (
              <dd key={line} className="text-mid">
                {line}
              </dd>
            ))}
          </div>
        ))}
      </dl>
      <p className="mt-5 text-mid">
        Schema only knows what the name says. “Unknown” means the name leaves it out, and that counts for less than the same thing spelled
        out.
      </p>
    </details>
  );
}
