import { useState } from 'react';
import { useSettings, useTrash } from '@/api/hooks';
import { ConfirmDialog } from '@/components/ui';
import { formatBytes, formatNumber } from '@/lib/format';
import { useSaveSetting } from '../api';
import { settingInfo } from '../catalog';
import { Group, GroupCard, LoadError, RadioRow, RowSkeleton, SegmentedRow, ToggleRow } from '../controls';
import { CLEAR_SOLVED_DEFAULT, MODE_CARDS, clearSolvedOptions, deleteReplacedOptions, deletesReplacedNow, selectedKey } from '../mapping';

export function MovingTopic() {
  const settings = useSettings();
  const save = useSaveSetting();
  const s = settings.data;
  if (!s) {
    return settings.isPending ? (
      <>
        <RowSkeleton rows={2} />
        <RowSkeleton rows={3} />
      </>
    ) : (
      <LoadError error={settings.error} onRetry={() => void settings.refetch()} what="your settings" />
    );
  }
  const solvedAfter = s.clear_solved_after_hours === undefined ? CLEAR_SOLVED_DEFAULT : s.clear_solved_after_hours;
  const solved = clearSolvedOptions(solvedAfter);
  return (
    <>
      <Group group="getting">
        <GroupCard group="getting">
          <RadioRow
            row="mode"
            options={MODE_CARDS}
            value={s.default_mode}
            onChange={(v) => save('default_mode', v, 'what happens to the downloaded file')}
          />
          <ToggleRow row="subtitles" checked={s.move_sidecars} onChange={(v) => save('move_sidecars', v, 'bringing subtitles along')} />
        </GroupCard>
      </Group>
      <Group group="cleanup">
        <GroupCard
          group="cleanup"
          more={
            <SegmentedRow
              row="solved"
              options={solved.map((o) => ({ value: o.key, label: o.label }))}
              value={selectedKey(solved, solvedAfter)}
              onChange={(key) => {
                const o = solved.find((x) => x.key === key);
                if (o) save('clear_solved_after_hours', o.value, 'when solved problems leave Home');
              }}
            />
          }
        >
          <ToggleRow
            row="emptyFolders"
            checked={s.remove_empty_source_folders}
            onChange={(v) => save('remove_empty_source_folders', v, 'deleting the empty download folder')}
          />
          <ToggleRow
            row="leftovers"
            checked={s.clean_release_folders ?? true}
            onChange={(v) => save('clean_release_folders', v, 'clearing out leftovers')}
          />
          <ReplacedRow
            value={s.delete_replaced_after_days ?? null}
            onChange={(v) => save('delete_replaced_after_days', v, 'when replaced files are deleted')}
          />
        </GroupCard>
      </Group>
    </>
  );
}

function ReplacedRow({ value, onChange }: { value: number | null; onChange: (v: number | null) => void }) {
  const trash = useTrash().data;
  const [asking, setAsking] = useState<number | null>(null);
  const options = deleteReplacedOptions(value);
  const held = trash && `${formatNumber(trash.files)} file${trash.files === 1 ? '' : 's'} (${formatBytes(trash.bytes)})`;
  return (
    <>
      <SegmentedRow
        row="replaced"
        help={`${settingInfo('replaced').help}${held ? (trash.files > 0 ? ` In the trash now: ${held}.` : ' The trash is empty.') : ''}`}
        options={options.map((o) => ({ value: o.key, label: o.label }))}
        value={selectedKey(options, value)}
        onChange={(key) => {
          const o = options.find((x) => x.key === key);
          if (!o) return;
          if (deletesReplacedNow(o.value, trash)) setAsking(o.value);
          else onChange(o.value);
        }}
      />
      <ConfirmDialog
        open={asking !== null}
        onClose={() => setAsking(null)}
        onConfirm={() => {
          if (asking !== null) onChange(asking);
          setAsking(null);
        }}
        tone="danger"
        title={`Delete files replaced more than ${asking ?? 0} days ago?`}
        description={`Schema deletes them for good within the hour, and from then on every replaced file once it’s ${asking ?? 0} days old. Undo can’t bring a deleted file back.${held ? ` The trash now holds ${held}.` : ''}`}
        confirmLabel="Delete them"
      />
    </>
  );
}
