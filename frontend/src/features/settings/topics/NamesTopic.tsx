import { ArrowRight } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useProviders, useSettings, useValidateFormat } from '@/api/hooks';
import { ButtonLink, Skeleton } from '@/components/ui';
import { useSaveProviders, useSaveSetting, useSetDefaultFormat } from '../api';
import { settingInfo } from '../catalog';
import { Group, GroupCard, LoadError, Row, RowSkeleton, SegmentedRow, SelectRow, ToggleRow } from '../controls';
import {
  EDIT_KINDS,
  LANGUAGES,
  NAMING_OPTIONS,
  PREVIEW_SAMPLES,
  WATCH_APPS,
  namingLabel,
  presetExpression,
  presetIdFor,
  type EditKind,
  type NamingChoice,
  type WatchApp,
} from '../mapping';
import { useNaming } from '../useNaming';

const KIND_ROW = { movie: 'filmNames', series: 'tvNames', anime: 'animeNames' } as const satisfies Record<EditKind, string>;
const KIND_NAME: Record<EditKind, string> = { movie: 'Film', series: 'TV', anime: 'Anime' };

export function NamesTopic() {
  return (
    <>
      <Naming />
      <Titles />
    </>
  );
}

function Naming() {
  const { choices, presets, isPending, error, refetch } = useNaming();
  const setDefault = useSetDefaultFormat();
  const navigate = useNavigate();
  const probing = useSettings().data?.probe_media ?? true;

  // Your own naming rules say themselves what goes into a name: the switch is about the others.
  const switchable = EDIT_KINDS.filter((k) => choices[k].choice !== 'custom');
  const quality = switchable.length > 0 && switchable.every((k) => choices[k].quality);

  const pick = (kind: EditKind, choice: NamingChoice, withQuality = choices[kind].choice === 'custom' ? quality : choices[kind].quality) => {
    if (choice === 'custom') {
      navigate(`/settings/formula?kind=${kind}`);
      return;
    }
    const preset = presets.find((p) => p.id === presetIdFor(choice, kind));
    if (!preset || (choices[kind].choice === choice && choices[kind].quality === withQuality)) return;
    // Only overwrite the current default when it holds a preset; a custom rule is kept as its own format.
    setDefault(kind, presetExpression(preset, withQuality), namingLabel(kind, choice), choices[kind].choice !== 'custom');
  };

  if (isPending || error) {
    return (
      <Group group="naming">
        {isPending ? <RowSkeleton rows={3} /> : <LoadError error={error} onRetry={refetch} what="the names" />}
      </Group>
    );
  }

  const used = EDIT_KINDS.map((k) => choices[k].choice);
  const app = WATCH_APPS.find((a) => used.every((c) => c === a.value))?.value ?? null;
  return (
    <Group group="naming">
      <GroupCard
        group="naming"
        more={
          <>
            {EDIT_KINDS.map((k) => {
              const { choice, format } = choices[k];
              return (
                <SelectRow<NamingChoice>
                  key={k}
                  row={KIND_ROW[k]}
                  value={choice}
                  options={NAMING_OPTIONS[k]}
                  onChange={(v) => pick(k, v)}
                  aside={choice === 'custom' && format && <p className="text-[15px] text-mid">Now using your rule “{format.name}”.</p>}
                />
              );
            })}
            <Row row="formula">
              {({ helpId }) => (
                <ButtonLink to="/settings/formula" size="xl" aria-describedby={helpId}>
                  Open the editor
                </ButtonLink>
              )}
            </Row>
          </>
        }
      >
        <SegmentedRow<WatchApp>
          row="app"
          options={WATCH_APPS}
          value={app}
          onChange={(v) => EDIT_KINDS.forEach((k) => pick(k, v))}
          aside={
            app === null && (
              <p className="text-[15px] text-mid">
                Now:{' '}
                {new Set(used.map((c, i) => namingLabel(EDIT_KINDS[i], c))).size === 1
                  ? namingLabel('movie', used[0]).replace(/^My own/, 'your own')
                  : EDIT_KINDS.map((k, i) => `${KIND_NAME[k]}: ${namingLabel(k, used[i])}`).join('. ')}
                .
              </p>
            )
          }
        />
        <ToggleRow
          row="quality"
          checked={quality}
          disabled={switchable.length === 0}
          onChange={(on) => switchable.forEach((k) => pick(k, choices[k].choice, on))}
          aside={
            switchable.length < EDIT_KINDS.length ? (
              <p className="text-[15px] text-mid">Names made by your own rule stay as you wrote them.</p>
            ) : (
              quality &&
              !probing && (
                <p className="text-[15px] text-mid">
                  “{settingInfo('probe').label}” is turned off, so Schema only knows what the download’s name says.
                </p>
              )
            )
          }
        />
        <Row row="preview" layout="below">
          {({ id, labelId }) => (
            <div id={id} role="group" aria-labelledby={labelId} aria-live="polite" className="flex flex-col gap-3">
              {EDIT_KINDS.map((k) => (
                <PreviewBox key={k} kind={k} expression={choices[k].format?.expression} />
              ))}
            </div>
          )}
        </Row>
      </GroupCard>
    </Group>
  );
}

function PreviewBox({ kind, expression }: { kind: EditKind; expression: string | undefined }) {
  const sample = PREVIEW_SAMPLES[kind];
  const q = useValidateFormat(expression ? { expression, kind, samples: [sample] } : null);
  const out = q.data?.samples[0];
  return (
    <div className="flex min-w-0 flex-col gap-1 rounded-xl bg-ink-950 px-4 py-3.5">
      <span className="text-sm text-muted">{KIND_NAME[kind]}</span>
      <span className="font-mono text-sm leading-[1.55] text-mid [overflow-wrap:anywhere]">{sample}</span>
      <span className="flex items-start gap-2.5">
        <ArrowRight className="mt-0.5 h-[18px] w-[18px] shrink-0 text-accent" aria-label="becomes" />
        <span className="min-w-0 flex-1 font-mono text-sm leading-[1.55] [overflow-wrap:anywhere]">
          {!expression ? (
            <span className="text-muted">No names chosen yet</span>
          ) : q.isPending ? (
            <Skeleton className="mt-1 h-4 w-3/4" />
          ) : out?.output ? (
            <span className={q.isPlaceholderData ? 'opacity-60' : undefined}>{out.output}</span>
          ) : (
            <span className="text-danger">{out?.error ?? q.data?.issues[0]?.message ?? 'Could not make an example'}</span>
          )}
        </span>
      </span>
    </div>
  );
}

function Titles() {
  const settings = useSettings();
  const providers = useProviders();
  const saveSetting = useSaveSetting();
  const saveProviders = useSaveProviders();
  const s = settings.data;
  if (!s) {
    return (
      <Group group="titles">
        {settings.isPending ? (
          <RowSkeleton rows={2} />
        ) : (
          <LoadError error={settings.error} onRetry={() => void settings.refetch()} what="your settings" />
        )}
      </Group>
    );
  }
  const language = providers.data?.language ?? s.language ?? 'en';
  const known = LANGUAGES.some((l) => l.code === language);
  const languages = known ? LANGUAGES : [...LANGUAGES, { code: language, name: `Other (${language})` }];
  const setLanguage = (code: string) => {
    void saveProviders({ language: code }, 'the language for titles');
    // The app settings carry a copy of the language; keep both in step.
    if (s.language !== code) saveSetting('language', code, 'the language for titles');
  };
  return (
    <Group group="titles">
      <GroupCard group="titles">
        <SelectRow row="language" value={language} onChange={setLanguage} options={languages.map((l) => ({ value: l.code, label: l.name }))} />
        <ToggleRow
          row="inPlace"
          checked={s.rename_folders_in_place}
          onChange={(v) => saveSetting('rename_folders_in_place', v, 'renaming a film’s folder')}
        />
      </GroupCard>
    </Group>
  );
}
