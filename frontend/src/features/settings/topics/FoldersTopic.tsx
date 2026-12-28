import { useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { useFormats, useScanWatchFolder, useSettings, useWatchFolders } from '@/api/hooks';
import type { MediaKind, RenameMode, WatchFolderOut } from '@/api/types';
import { Button, ConfirmDialog, PathText } from '@/components/ui';
import { toast } from '@/lib/toast';
import { useSaveSettings, useWatchFolderActions } from '../api';
import { ChipsRow, Group, GroupCard, LoadError, PathRow, Row, RowSkeleton, SegmentedRow, SelectRow, ToggleRow } from '../controls';
import { KIND_PLURAL, MODE_CARDS, checkAbsolutePath, normalizePath, selectedKey, settleOptions, type EditKind } from '../mapping';

const KINDS: { value: 'auto' | EditKind; label: string }[] = [
  { value: 'auto', label: 'A mix, work it out' },
  { value: 'movie', label: 'Films' },
  { value: 'series', label: 'TV' },
  { value: 'anime', label: 'Anime' },
];

export function FoldersTopic() {
  return (
    <>
      <Arrive />
      <Library />
    </>
  );
}

/* ------------------------------------------------------------------ where downloads arrive */

function Arrive() {
  const watch = useWatchFolders();
  const [adding, setAdding] = useState(false);
  const folders = watch.data ?? [];
  return (
    <Group group="arrive">
      {watch.isPending ? (
        <RowSkeleton rows={3} />
      ) : watch.isError ? (
        <LoadError error={watch.error} onRetry={() => void watch.refetch()} what="your downloads folders" />
      ) : (
        <>
          {folders.map((f, i) => (
            <FolderCard
              key={f.id}
              folder={f}
              many={folders.length > 1}
              addMore={
                i === folders.length - 1 && (
                  <Row row="addFolder">
                    {({ helpId }) => (
                      <Button size="xl" aria-describedby={helpId} disabled={adding} onClick={() => setAdding(true)}>
                        Add a folder
                      </Button>
                    )}
                  </Row>
                )
              }
            />
          ))}
          {(folders.length === 0 || adding) && <NewFolderCard onDone={() => setAdding(false)} cancellable={folders.length > 0} />}
        </>
      )}
    </Group>
  );
}

function FolderCard({ folder: f, many, addMore }: { folder: WatchFolderOut; many: boolean; addMore: ReactNode }) {
  const { update, remove } = useWatchFolderActions();
  const formats = useFormats();
  const settings = useSettings();
  const [confirmRemove, setConfirmRemove] = useState(false);
  const settle = settleOptions(f.settle_seconds);
  const mode = MODE_CARDS.find((m) => m.value === (settings.data?.default_mode ?? 'move'));
  const problem = !f.enabled
    ? null
    : f.status === 'missing'
      ? 'Schema can’t find this folder.'
      : f.status === 'error'
        ? (f.last_error ?? 'Schema can’t watch this folder.')
        : null;

  return (
    <GroupCard
      group="arrive"
      startOpen={many && !!(f.mode || f.format_id !== null || f.dest_root)}
      more={
        <>
          <ToggleRow
            row="recursive"
            part={f.id}
            checked={f.recursive}
            onChange={(recursive) => update(f.id, { recursive }, 'looking inside subfolders')}
          />
          <SegmentedRow
            row="wait"
            part={f.id}
            options={settle.map((o) => ({ value: o.key, label: o.label }))}
            value={selectedKey(settle, f.settle_seconds)}
            onChange={(key) => {
              const o = settle.find((x) => x.key === key);
              if (o) update(f.id, { settle_seconds: o.value }, 'the waiting time');
            }}
          />
          <SegmentedRow
            row="kind"
            part={f.id}
            options={KINDS}
            value={f.kind && f.kind !== 'unknown' ? f.kind : 'auto'}
            onChange={(v) => update(f.id, { kind: v === 'auto' ? null : v }, 'what arrives in this folder')}
          />
          <SelectRow<RenameMode | 'default'>
            row="folderMode"
            part={f.id}
            value={f.mode ?? 'default'}
            onChange={(v) => update(f.id, { mode: v === 'default' ? null : v }, 'this folder’s way of moving')}
            options={[
              { value: 'default', label: `Same as everywhere else${mode ? ` (${mode.label})` : ''}` },
              ...MODE_CARDS.map((m) => ({ value: m.value, label: m.label })),
            ]}
          />
          <SelectRow
            row="folderNames"
            part={f.id}
            value={f.format_id === null ? 'default' : String(f.format_id)}
            onChange={(v) => update(f.id, { format_id: v === 'default' ? null : Number(v) }, 'this folder’s names')}
            options={[
              { value: 'default', label: 'Same as everywhere else' },
              ...(formats.data ?? [])
                .filter((fm) => fm.id > 0)
                .map((fm) => ({
                  value: String(fm.id),
                  label: `${fm.name}${fm.kind !== 'unknown' ? ` (${KIND_PLURAL[fm.kind]})` : ''}`,
                })),
            ]}
          />
          <PathRow
            row="folderDest"
            part={f.id}
            value={f.dest_root ?? ''}
            placeholder="Not used"
            onCommit={(v) => update(f.id, { dest_root: v ? normalizePath(v) : null }, 'where this folder’s files go')}
          />
          <Row row="removeFolder" part={f.id}>
            {({ helpId }) => (
              <Button size="xl" aria-describedby={helpId} onClick={() => setConfirmRemove(true)}>
                Remove
              </Button>
            )}
          </Row>
          {addMore}
        </>
      }
    >
      <PathRow
        row="downloads"
        part={f.id}
        value={f.path}
        placeholder="/media/downloads"
        allowEmpty={false}
        aside={problem && <p className="text-[15px] text-danger">{problem}</p>}
        onCommit={(path) => update(f.id, { path: normalizePath(path) }, 'the downloads folder')}
      />
      <ToggleRow
        row="watch"
        part={f.id}
        checked={f.enabled}
        onChange={(enabled) => update(f.id, { enabled }, `watching this folder, ${enabled ? 'on' : 'off'}`)}
      />
      <ScanRow folder={f} />
      <ConfirmDialog
        open={confirmRemove}
        onClose={() => setConfirmRemove(false)}
        onConfirm={() => {
          remove(f.id);
          setConfirmRemove(false);
        }}
        tone="danger"
        title="Remove this downloads folder?"
        description="Schema stops watching it and forgets its options. The files in it stay where they are."
        confirmLabel="Remove"
      >
        <PathText path={f.path} wrap />
      </ConfirmDialog>
    </GroupCard>
  );
}

function ScanRow({ folder: f }: { folder: WatchFolderOut }) {
  const scan = useScanWatchFolder();
  const navigate = useNavigate();
  return (
    <Row row="scan" part={f.id}>
      {({ helpId }) => (
        <Button
          size="xl"
          aria-describedby={helpId}
          loading={scan.isPending}
          disabled={!f.enabled}
          onClick={() =>
            scan.mutate(f.id, {
              onSuccess: (job) =>
                toast.success('Looking through the folder', {
                  description: 'What it finds shows up on Home.',
                  action: { label: 'See the files', onClick: () => navigate(`/jobs/${job.id}`) },
                }),
            })
          }
        >
          Check now
        </Button>
      )}
    </Row>
  );
}

/** A folder that doesn't exist yet: created once a path is entered. */
function NewFolderCard({ onDone, cancellable }: { onDone: () => void; cancellable: boolean }) {
  const { create } = useWatchFolderActions();
  const [busy, setBusy] = useState(false);
  return (
    <GroupCard group="arrive">
      <PathRow
        row="downloads"
        part="new"
        label={cancellable ? 'Another downloads folder' : undefined}
        value=""
        autoFocus={cancellable}
        placeholder={busy ? 'Adding' : '/media/downloads'}
        onCommit={(path) => {
          if (!path || busy) return;
          setBusy(true);
          void create({
            path: normalizePath(path),
            enabled: true,
            recursive: true,
            kind: null,
            auto_execute: true,
            settle_seconds: 30,
            format_id: null,
            dest_root: null,
            mode: null,
          }).then((saved) => {
            setBusy(false);
            if (saved) onDone();
          });
        }}
      />
      {cancellable && (
        <div className="px-[22px] py-3">
          <Button size="xl" variant="subtle" data-no-commit onMouseDown={(e) => e.preventDefault()} onClick={onDone}>
            Cancel
          </Button>
        </div>
      )}
    </GroupCard>
  );
}

/* ------------------------------------------------------------------ where finished files go */

const ROOTS: { row: 'movies' | 'tv' | 'anime'; kind: Exclude<MediaKind, 'unknown'>; placeholder: string; what: string }[] = [
  { row: 'movies', kind: 'movie', placeholder: '/media/movies', what: 'the movies folder' },
  { row: 'tv', kind: 'series', placeholder: '/media/tv', what: 'the TV folder' },
  { row: 'anime', kind: 'anime', placeholder: '/media/anime', what: 'the anime folder' },
];

function Library() {
  const settings = useSettings();
  const save = useSaveSettings();
  const s = settings.data;
  return (
    <Group group="library">
      {settings.isPending ? (
        <RowSkeleton rows={3} />
      ) : !s ? (
        <LoadError error={settings.error} onRetry={() => void settings.refetch()} what="your settings" />
      ) : (
        <GroupCard
          group="library"
          more={
            <ChipsRow
              row="allowed"
              value={s.allowed_roots}
              onChange={(v) => save((st) => ({ ...st, allowed_roots: v }), 'the folders Schema may touch')}
              normalize={normalizePath}
              check={checkAbsolutePath}
              split={false}
              placeholder="/media"
              noun="folder"
            />
          }
        >
          {ROOTS.map(({ row, kind, placeholder, what }) => (
            <PathRow
              key={row}
              row={row}
              value={s.library_roots[kind] ?? ''}
              placeholder={placeholder}
              onCommit={(v) =>
                save((st) => {
                  const library_roots = { ...st.library_roots };
                  if (v) library_roots[kind] = normalizePath(v);
                  else delete library_roots[kind];
                  return { ...st, library_roots };
                }, what)
              }
            />
          ))}
        </GroupCard>
      )}
    </Group>
  );
}
