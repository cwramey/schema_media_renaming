import { useState } from 'react';
import { Link } from 'react-router-dom';
import { File, Film, Tv, Undo2 } from 'lucide-react';
import { useHomeAction, useUndoOperation, useUndoOperations } from '@/api/hooks';
import type { HomeOut, MediaKind } from '@/api/types';
import { relativeDay } from '@/features/history/days';
import { undoReturnsFile, undoWords } from '@/lib/words';
import { Button } from '@/components/ui';
import { libraryRows, totalsSentence, type LibraryRow } from './status';

const KIND_ICON: Record<MediaKind, typeof Film> = { movie: Film, series: Tv, anime: Tv, unknown: File };

/** A row that was put back stays where it was (the server drops it from the list) so it can be added again. */
interface PutBack {
  row: LibraryRow;
  index: number;
}

export function LibraryList({ library }: { library: HomeOut['library'] }) {
  const [back, setBack] = useState<PutBack[]>([]);
  const gone = new Set(back.flatMap((b) => b.row.cards.map((c) => c.operation_id)));
  const rows = libraryRows(library.recent.filter((c) => !gone.has(c.operation_id)));
  const shown: { row: LibraryRow; undone: boolean }[] = rows.map((row) => ({ row, undone: false }));
  for (const b of back) shown.splice(Math.min(b.index, shown.length), 0, { row: b.row, undone: true });

  return (
    <section aria-labelledby="added" className="flex flex-col gap-1.5">
      <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
        <h2 id="added" className="text-2xl font-semibold">
          Added to your library
        </h2>
        <Link to="/history" className="text-accent underline-offset-2 hover:underline">
          See everything in History
        </Link>
      </div>
      <p className="text-mid">{totalsSentence(library.total_files, library.total_bytes)}</p>
      {shown.length > 0 && (
        <ul>
          {shown.map(({ row, undone }, index) => (
            <Row
              key={row.key}
              row={row}
              undone={undone}
              onUndone={() => setBack((b) => [...b, { row, index }])}
              onAddedAgain={() => setBack((b) => b.filter((x) => x.row.key !== row.key))}
            />
          ))}
        </ul>
      )}
    </section>
  );
}

function Row({
  row,
  undone,
  onUndone,
  onAddedAgain,
}: {
  row: LibraryRow;
  undone: boolean;
  onUndone: () => void;
  onAddedAgain: () => void;
}) {
  const undoOne = useUndoOperation();
  const undoMany = useUndoOperations();
  const act = useHomeAction();
  const [asking, setAsking] = useState(false);
  const { cards } = row;
  const many = cards.length > 1;
  const Icon = KIND_ICON[cards[0].kind];
  const items = cards.map((c) => c.item_id).filter((id): id is number => typeof id === 'number');
  const busy = undoOne.isPending || undoMany.isPending;

  const undo = () => {
    const done = { onSuccess: onUndone, onSettled: () => setAsking(false) };
    if (many) undoMany.mutate(cards.map((c) => c.operation_id), done);
    else undoOne.mutate(cards[0].operation_id, done);
  };
  const addAgain = async () => {
    try {
      for (const id of items) await act.mutateAsync({ key: `item:${id}`, action: 'retry' });
      onAddedAgain();
    } catch {
      /* the mutation shows its error */
    }
  };

  const says = asking
    ? undoWords(cards)
    : !undone
      ? row.says
      : !undoReturnsFile(cards[0].mode)
        ? 'Taken out of your library again.'
        : many
          ? 'Going back to where they came from, with their old names.'
          : 'Back where it came from, with its old name.';

  return (
    <li className="flex flex-wrap items-center gap-x-4 gap-y-2.5 border-b border-ink-800 py-3.5">
      <span className="grid h-11 w-11 shrink-0 place-items-center rounded-[10px] bg-ink-850 text-mid" aria-hidden>
        <Icon className="h-[22px] w-[22px]" />
      </span>
      <div className="min-w-0 flex-[1_1_200px]" role="status">
        <div className="text-[17px] font-semibold leading-6 [overflow-wrap:anywhere]">{row.title}</div>
        <div className="text-[15px] text-mid">{says}</div>
      </div>
      {asking ? (
        <div className="flex flex-wrap gap-2">
          <Button size="xl" variant="primary" loading={busy} onClick={undo} autoFocus>
            Yes, undo {many ? 'them' : 'it'}
          </Button>
          <Button size="xl" variant="subtle" disabled={busy} onClick={() => setAsking(false)}>
            Cancel
          </Button>
        </div>
      ) : undone ? (
        items.length === cards.length && (
          <Button size="xl" variant="subtle" loading={act.isPending} onClick={() => void addAgain()}>
            Add {many ? 'them' : 'it'} again
          </Button>
        )
      ) : (
        <div className="flex items-center gap-2">
          <span className="text-[15px] text-muted">{relativeDay(cards[0].ts)}</span>
          {cards.every((c) => c.can_undo) && (
            <Button
              size="xl"
              variant="subtle"
              aria-label={`Undo ${row.title}`}
              leftIcon={<Undo2 className="h-[18px] w-[18px]" aria-hidden />}
              onClick={() => setAsking(true)}
            >
              Undo
            </Button>
          )}
        </div>
      )}
    </li>
  );
}
