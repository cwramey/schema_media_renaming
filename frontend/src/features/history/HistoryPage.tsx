import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Search } from 'lucide-react';
import { useHistory } from '@/api/hooks';
import type { HistoryQuery } from '@/api/keys';
import type { HistoryFilter } from '@/api/types';
import { cn } from '@/lib/cn';
import { useDebounced, useDocumentTitle } from '@/lib/hooks';
import { Button, ErrorState, Skeleton, controlBase } from '@/components/ui';
import { PageHead, Screen } from '@/components/layout/Screen';
import { groupByDay } from './days';
import { HistoryLineItem } from './HistoryLineItem';
import { historyLines } from './lines';

const FILTERS: { value: HistoryFilter; label: string }[] = [
  { value: 'all', label: 'Everything' },
  { value: 'moved', label: 'Added' },
  { value: 'skipped', label: 'Left alone' },
  { value: 'problems', label: 'Problems' },
  { value: 'undone', label: 'Put back' },
];

type KindChoice = NonNullable<HistoryQuery['kind']> | 'all';
const KINDS: { value: KindChoice; label: string }[] = [
  { value: 'all', label: 'Films, TV and anime' },
  { value: 'movie', label: 'Films only' },
  { value: 'series', label: 'TV only' },
  { value: 'anime', label: 'Anime only' },
];

const isFilter = (v: string | null): v is HistoryFilter => FILTERS.some((f) => f.value === v);
const isKind = (v: string | null): v is NonNullable<HistoryQuery['kind']> => v === 'movie' || v === 'series' || v === 'anime';

const field = cn(controlBase, 'h-[46px] rounded-[10px] text-base');

/** History: everything Schema did with a file, newest first, one day at a time. Filters live in the URL. */
export function HistoryPage() {
  useDocumentTitle('History');
  const [params, setParams] = useSearchParams();
  const searchId = useId();
  const kindId = useId();

  const rawFilter = params.get('filter');
  const filter: HistoryFilter = isFilter(rawFilter) ? rawFilter : 'all';
  const rawKind = params.get('kind');
  const kind = isKind(rawKind) ? rawKind : undefined;
  const urlQ = params.get('q') ?? '';

  // The search box writes `?q=` (debounced); a `?q=` from a link or the Back button fills the box.
  const [text, setText] = useState(urlQ);
  const debounced = useDebounced(text, 250);
  const lastWritten = useRef(urlQ);
  useEffect(() => {
    if (urlQ === lastWritten.current) return;
    lastWritten.current = urlQ;
    setText(urlQ);
  }, [urlQ]);
  const setParam = (key: string, value: string | null) =>
    setParams(
      (cur) => {
        const p = new URLSearchParams(cur);
        if (value) p.set(key, value);
        else p.delete(key);
        return p;
      },
      { replace: true },
    );
  useEffect(() => {
    const next = debounced.trim();
    if (next === urlQ.trim()) return;
    lastWritten.current = next;
    setParam('q', next || null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [debounced]);

  const showAll = () => {
    lastWritten.current = '';
    setText('');
    setParams({}, { replace: true });
  };

  const query: HistoryQuery = { filter, q: urlQ.trim() || undefined, kind };
  const history = useHistory(query);
  const entries = useMemo(() => history.data?.pages.flatMap((p) => p.entries) ?? [], [history.data]);
  const days = useMemo(() => groupByDay(entries).map((d) => ({ ...d, lines: historyLines(d.entries) })), [entries]);
  const filtered = filter !== 'all' || !!query.q || !!kind;

  return (
    <Screen className="gap-8">
      <PageHead
        title="History"
        lead="Everything Schema has done with your files, newest first. Open a line to see what changed, or to put a file back."
      />

      <div className="flex flex-wrap items-center gap-3">
        <div className="relative min-w-0 flex-[1_1_280px]">
          <label htmlFor={searchId} className="sr-only">
            Search by title or file name
          </label>
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-5 w-5 -translate-y-1/2 text-muted" aria-hidden />
          <input
            id={searchId}
            type="search"
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="Search by title or file name"
            className={cn(field, 'pl-11 pr-3.5')}
          />
        </div>
        <div className="w-full sm:w-auto">
          <label htmlFor={kindId} className="sr-only">
            Kind of file
          </label>
          <select
            id={kindId}
            value={kind ?? 'all'}
            onChange={(e) => setParam('kind', e.target.value === 'all' ? null : e.target.value)}
            className={cn(field, 'px-3')}
          >
            {KINDS.map((k) => (
              <option key={k.value} value={k.value}>
                {k.label}
              </option>
            ))}
          </select>
        </div>
        <div role="group" aria-label="Show" className="flex w-full flex-wrap gap-1.5">
          {FILTERS.map((f) => (
            <button
              key={f.value}
              type="button"
              aria-pressed={f.value === filter}
              onClick={() => setParam('filter', f.value === 'all' ? null : f.value)}
              className={cn(
                'min-h-11 rounded-full border px-4 py-2 transition-colors',
                f.value === filter
                  ? 'border-btn bg-btn font-semibold text-btn-ink'
                  : 'border-ink-800 bg-ink-850 font-medium hover:border-muted',
              )}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>

      {history.isPending ? (
        <HistorySkeleton />
      ) : history.isError && entries.length === 0 ? (
        <ErrorState error={history.error} onRetry={() => void history.refetch()} title="Could not load History" />
      ) : entries.length === 0 ? (
        <div className="flex flex-col items-start gap-3 rounded-2xl bg-ink-900 px-7 py-10">
          <strong className="text-lg font-semibold">{filtered ? 'Nothing matches that' : 'Nothing here yet'}</strong>
          {filtered ? (
            <Button size="xl" onClick={showAll}>
              Show everything again
            </Button>
          ) : (
            <p className="text-mid">As soon as Schema does something with a file, it shows up here.</p>
          )}
        </div>
      ) : (
        <>
          {days.map((day) => (
            <section key={day.key} aria-labelledby={`day-${day.key}`} className="flex flex-col gap-2.5">
              <h2 id={`day-${day.key}`} className="text-xl font-semibold">
                {day.name} <span className="font-sans text-base font-normal tracking-normal text-muted">{day.date}</span>
              </h2>
              <ul className="overflow-hidden rounded-2xl bg-ink-900">
                {day.lines.map((line) => (
                  <HistoryLineItem key={line.key} line={line} />
                ))}
              </ul>
            </section>
          ))}
          {history.hasNextPage && (
            <Button size="xl" className="self-center" loading={history.isFetchingNextPage} onClick={() => void history.fetchNextPage()}>
              Show older days
            </Button>
          )}
        </>
      )}
    </Screen>
  );
}

function HistorySkeleton() {
  return (
    <div className="flex flex-col gap-8" aria-busy="true" aria-label="Loading History">
      {[2, 4].map((rows) => (
        <div key={rows} className="flex flex-col gap-2.5">
          <Skeleton className="h-6 w-52" />
          <div className="rounded-2xl bg-ink-900">
            {Array.from({ length: rows }, (_, j) => (
              <div key={j} className="flex items-center gap-4 border-b border-ink-950 px-5 py-4 last:border-b-0">
                <Skeleton className="h-10 w-10 !rounded-full" />
                <div className="flex min-w-0 flex-1 flex-col gap-2">
                  <Skeleton className="h-5 w-80 max-w-full" />
                  <Skeleton className="h-4 w-32" />
                </div>
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}
