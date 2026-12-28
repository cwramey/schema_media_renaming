import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { Search } from 'lucide-react';
import { useItem, useRematchItem, useSearchItem } from '@/api/hooks';
import type { Candidate, MatchHint, MediaKind } from '@/api/types';
import { cn } from '@/lib/cn';
import { parseIntList } from '@/lib/format';
import { providerLabel } from '@/lib/labels';
import { fullTitle, libraryFolder } from '@/lib/words';
import { Button, Dialog, ErrorState, SkeletonRows, controlBase } from '@/components/ui';
import { Poster } from '@/components/ui/Poster';
import { candidateRef, posterOf } from '@/features/jobs/workspace/model';
import type { Answer } from './questions';
import { PickLabel, pickClass } from './QuestionCard';

type Kind = Exclude<MediaKind, 'unknown'>;
const KINDS: { value: Kind; label: string }[] = [
  { value: 'movie', label: 'Film' },
  { value: 'series', label: 'TV show' },
  { value: 'anime', label: 'Anime' },
];

const field = cn(controlBase, 'h-[46px] rounded-[10px] px-3.5 text-base');

/** "Search for another title": looks a name up and answers the question with the one you choose. */
export function FindTitleDialog({
  itemId,
  media,
  detailsLink,
  onClose,
  onPick,
}: {
  itemId: number;
  media: MediaKind;
  detailsLink: string | null;
  onClose: () => void;
  onPick: (answer: Answer) => void;
}) {
  const item = useItem(itemId);
  const search = useSearchItem();
  const rematch = useRematchItem();
  const [kind, setKind] = useState<Kind>(media === 'unknown' ? 'movie' : media);
  const [query, setQuery] = useState('');
  const [season, setSeason] = useState('');
  const [episode, setEpisode] = useState('');
  const [results, setResults] = useState<Candidate[] | null>(null);
  const filled = useRef(false);
  const parsed = item.data?.parsed;

  const run = (text: string, k: Kind) => {
    const q = text.trim();
    if (q) search.mutate({ id: itemId, body: { query: q, kind: k, year: null, provider: null } }, { onSuccess: setResults });
  };

  // Start from what the file name says, and search for it straight away.
  useEffect(() => {
    if (!parsed || filled.current) return;
    filled.current = true;
    const k = parsed.kind === 'unknown' ? kind : parsed.kind;
    setKind(k);
    setQuery(parsed.title ?? '');
    setSeason(parsed.season === null ? '' : String(parsed.season));
    setEpisode((parsed.episodes.length ? parsed.episodes : parsed.absolute).join(', '));
    run(parsed.title ?? '', k);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [parsed]);

  const pick = (c: Candidate) => {
    // Search results aren't stored on the file, so it is matched again with this title as the answer.
    const hint: MatchHint = { kind: c.kind, provider: c.provider, ref: candidateRef(c) };
    const episodes = parseIntList(episode);
    if (c.kind !== 'movie') {
      if (season.trim()) hint.season = Number(season);
      // Without a season the number counts from the very first episode, the way anime often does.
      if (episodes.length) hint[season.trim() || c.kind !== 'anime' ? 'episodes' : 'absolute'] = episodes;
    }
    rematch.mutate(
      { id: itemId, body: { hint } },
      {
        onSuccess: (saved) => {
          const title = c.year ? `${c.title} (${c.year})` : c.title;
          const full = c.kind === 'movie' ? title : fullTitle(title, season.trim() ? Number(season) : null, episodes[0]);
          onPick({
            label: 'This one',
            action: 'pick',
            candidateId: saved.selected_candidate_id ?? c.id,
            done: `${full} is on its way to ${libraryFolder(c.kind)}.`,
          });
        },
      },
    );
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    run(query, kind);
  };

  return (
    <Dialog
      open
      onClose={onClose}
      size="lg"
      title="Search for the right title"
      description={item.data ? <span className="[overflow-wrap:anywhere]">For the file {item.data.filename}</span> : undefined}
      footer={
        <>
          {detailsLink && (
            <Link to={detailsLink} className="mr-auto text-[15px] text-accent underline-offset-2 hover:underline">
              See everything about this file
            </Link>
          )}
          <Button size="xl" variant="ghost" onClick={onClose}>
            Cancel
          </Button>
        </>
      }
    >
      <form onSubmit={submit} className="flex flex-col gap-3" role="search">
        <div role="group" aria-label="Kind" className="flex flex-wrap gap-2">
          {KINDS.map((k) => (
            <Button
              key={k.value}
              size="xl"
              variant={k.value === kind ? 'primary' : 'secondary'}
              aria-pressed={k.value === kind}
              onClick={() => {
                setKind(k.value);
                run(query, k.value);
              }}
            >
              {k.label}
            </Button>
          ))}
        </div>
        <div className="flex flex-wrap gap-2">
          <input
            type="search"
            aria-label="Title"
            placeholder="Type the title"
            data-autofocus
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              if (results?.length === 0) setResults(null); // "Nothing found" was about the old text
            }}
            className={cn(field, 'w-auto min-w-0 flex-[1_1_220px]')}
          />
          <Button type="submit" size="xl" loading={search.isPending} leftIcon={<Search className="h-[18px] w-[18px]" aria-hidden />}>
            Search
          </Button>
        </div>
        {kind !== 'movie' && (
          <div className="flex flex-wrap gap-3">
            {(
              [
                ['Season', season, setSeason],
                ['Episode', episode, setEpisode],
              ] as const
            ).map(([label, value, set]) => (
              <label key={label} className="flex items-center gap-2.5 text-mid">
                {label}
                <input inputMode="numeric" value={value} onChange={(e) => set(e.target.value)} className={cn(field, '!w-24')} />
              </label>
            ))}
          </div>
        )}
      </form>

      <div className="mt-4 flex flex-col gap-2.5" aria-live="polite">
        {item.isError ? (
          <ErrorState compact error={item.error} title="Could not read this file’s details" onRetry={() => void item.refetch()} />
        ) : search.isPending || (!results && item.isPending) ? (
          <SkeletonRows rows={4} />
        ) : results?.length === 0 ? (
          <p className="py-4 text-mid">Nothing found with that name. Try fewer words, or the original title.</p>
        ) : (
          results?.map((c) => (
            <button
              key={c.id}
              type="button"
              disabled={rematch.isPending}
              onClick={() => pick(c)}
              className={cn(pickClass, 'flex items-center gap-3.5 py-2.5 pl-2.5 pr-3.5')}
            >
              <Poster url={posterOf(c)} kind={c.kind} width={44} className="rounded-md" />
              <span className="flex min-w-0 flex-1 flex-col">
                <strong className="font-semibold [overflow-wrap:anywhere]">
                  {c.title}
                  {c.year ? ` (${c.year})` : ''}
                </strong>
                <span className="text-[15px] text-mid">From {providerLabel(c.provider)}</span>
              </span>
              <PickLabel>This one</PickLabel>
            </button>
          ))
        )}
      </div>
    </Dialog>
  );
}
