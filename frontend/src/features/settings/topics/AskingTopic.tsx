import { useSettings, useWatchFolders } from '@/api/hooks';
import type { AppSettings } from '@/api/types';
import { Switch } from '@/components/ui';
import { useSaveSetting, useWatchFolderActions } from '../api';
import { ChipsRow, Group, GroupCard, LoadError, RadioRow, RowSkeleton, ToggleRow } from '../controls';
import { AUTO_CARDS, CONFLICT_CARDS, checkExtension, confidenceCards, normalizeExtension } from '../mapping';

export function AskingTopic() {
  const settings = useSettings();
  const s = settings.data;
  if (!s) {
    return settings.isPending ? (
      <>
        <RowSkeleton rows={2} />
        <RowSkeleton rows={2} />
      </>
    ) : (
      <LoadError error={settings.error} onRetry={() => void settings.refetch()} what="your settings" />
    );
  }
  return <Asking s={s} />;
}

function Asking({ s }: { s: AppSettings }) {
  const save = useSaveSetting();
  const sure = confidenceCards(s.min_confidence);
  return (
    <>
      <Group group="arrives">
        <GroupCard group="arrives">
          <AutoRow />
          <RadioRow
            row="sure"
            options={sure.options}
            value={sure.selected}
            onChange={(v) => save('min_confidence', Number(v), 'how sure Schema has to be')}
          />
        </GroupCard>
      </Group>
      <Group group="have">
        <GroupCard group="have">
          <RadioRow
            row="conflict"
            options={CONFLICT_CARDS}
            value={s.conflict_policy}
            onChange={(v) => save('conflict_policy', v, 'what happens when you already have it')}
          />
        </GroupCard>
      </Group>
      <Group group="leave">
        <GroupCard
          group="leave"
          more={
            <>
              <ToggleRow row="crc" checked={s.verify_crc} onChange={(v) => save('verify_crc', v, 'checking for damaged downloads')} />
              <ToggleRow row="probe" checked={s.probe_media} onChange={(v) => save('probe_media', v, 'looking inside the video file')} />
              <ChipsRow
                row="videoTypes"
                value={s.video_extensions}
                onChange={(v) => save('video_extensions', v, 'the files that count as videos')}
                normalize={normalizeExtension}
                check={checkExtension}
                placeholder="mkv"
                noun="video file type"
              />
              <ChipsRow
                row="companionTypes"
                value={s.sidecar_extensions}
                onChange={(v) => save('sidecar_extensions', v, 'the files that travel with a video')}
                normalize={normalizeExtension}
                check={checkExtension}
                placeholder="srt"
                noun="file type"
              />
              <ChipsRow
                row="ignore"
                value={s.ignore_patterns}
                onChange={(v) => save('ignore_patterns', v, 'the files to ignore')}
                placeholder="*.part"
                noun="pattern"
              />
            </>
          }
        >
          <ToggleRow row="samples" checked={s.skip_samples} onChange={(v) => save('skip_samples', v, 'skipping sample clips')} />
          <ToggleRow row="extras" checked={s.skip_extras} onChange={(v) => save('skip_extras', v, 'skipping trailers and bonus clips')} />
        </GroupCard>
      </Group>
    </>
  );
}

/** One answer for every downloads folder; with several folders each can still have its own. */
function AutoRow() {
  const folders = useWatchFolders().data ?? [];
  const { update } = useWatchFolderActions();
  const auto = folders.filter((f) => f.auto_execute).length;
  const value = folders.length === 0 ? null : auto === folders.length ? 'go' : auto === 0 ? 'ask' : null;
  return (
    <>
      <RadioRow
        row="auto"
        options={AUTO_CARDS}
        value={value}
        onChange={(v) => {
          for (const f of folders) {
            if (f.auto_execute !== (v === 'go')) update(f.id, { auto_execute: v === 'go' }, 'what Schema does with a file it recognizes');
          }
        }}
        aside={
          folders.length === 0 ? (
            <p className="text-[15px] text-mid">Choose a downloads folder first, under Folders.</p>
          ) : (
            value === null && <p className="text-[15px] text-mid">Your downloads folders differ. Choose one for all, or set each below.</p>
          )
        }
      />
      {folders.length > 1 && (
        <ul className="flex flex-col gap-1 px-[22px] py-3">
          {folders.map((f) => (
            <li key={f.id} className="flex min-h-11 items-center justify-between gap-4">
              <span className="min-w-0">
                <span className="block font-mono text-sm [overflow-wrap:anywhere]">{f.path}</span>
                <span className="text-[15px] text-mid">{f.auto_execute ? 'Files here move by themselves' : 'You see files here first'}</span>
              </span>
              <Switch
                size="lg"
                checked={f.auto_execute}
                aria-label={`Rename and move files from ${f.path} by itself`}
                onChange={(v) => update(f.id, { auto_execute: v }, 'what Schema does with a file it recognizes')}
              />
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
