import { useState } from 'react';
import { useProviders, useSettings, useTestProvider } from '@/api/hooks';
import type { ProviderStatus, ProvidersOut } from '@/api/types';
import { Button } from '@/components/ui';
import { PROVIDER_CREDENTIAL_FIELDS, providerLabel } from '@/lib/labels';
import { useSaveProviders } from '../api';
import { isSettingKey, type SettingKey } from '../catalog';
import { ConnRow, Group, GroupCard, LoadError, Row, RowSkeleton } from '../controls';
import { providerConn, sourceProblem } from '../mapping';
import { CredentialsForm } from './CredentialsForm';
import { DownloadApp } from './DownloadApp';
import { MediaServers } from './MediaServers';
import { SourceOrder } from './SourceOrder';

/** The order the sources are listed in; anything new comes last. */
const SOURCES: readonly string[] = ['tmdb', 'tvdb', 'anidb', 'trakt', 'tvmaze'] satisfies SettingKey[];
const MAIN_SOURCE = 'tmdb';

export function ConnectionsTopic() {
  const providers = useProviders();
  const settings = useSettings();
  return (
    <>
      <Group group="sources">
        {providers.isPending ? (
          <RowSkeleton rows={1} />
        ) : !providers.data ? (
          <LoadError error={providers.error} onRetry={() => void providers.refetch()} what="the title sources" />
        ) : (
          <Sources data={providers.data} />
        )}
      </Group>
      <Group group="servers">
        {settings.isPending ? (
          <RowSkeleton rows={2} />
        ) : !settings.data ? (
          <LoadError error={settings.error} onRetry={() => void settings.refetch()} what="your media apps" />
        ) : (
          <MediaServers servers={settings.data.media_servers} />
        )}
      </Group>
      <Group group="client">
        {settings.data ? <DownloadApp s={settings.data} /> : settings.isPending && <RowSkeleton rows={2} />}
      </Group>
    </>
  );
}

function Sources({ data }: { data: ProvidersOut }) {
  const rank = (name: string) => (SOURCES.includes(name) ? SOURCES.indexOf(name) : SOURCES.length);
  const sorted = [...data.statuses].sort((a, b) => rank(a.name) - rank(b.name));
  const isMain = (p: ProviderStatus) => p.name === MAIN_SOURCE;
  const others = sorted.filter((p) => !isMain(p));
  const failing = others.some((p) => p.configured && p.enabled && p.healthy === false);
  const [ordering, setOrdering] = useState(false);
  return (
    <GroupCard
      group="sources"
      startOpen={failing}
      more={
        <>
          {others.map((p) => (
            <SourceRow key={p.name} p={p} data={data} />
          ))}
          <Row row="order">
            {({ helpId }) => (
              <Button size="xl" aria-expanded={ordering} aria-describedby={helpId} onClick={() => setOrdering((o) => !o)}>
                {ordering ? 'Done' : 'Change the order'}
              </Button>
            )}
          </Row>
          {ordering && (
            <div className="px-[22px] py-[18px]">
              <SourceOrder data={data} />
            </div>
          )}
        </>
      }
    >
      {sorted.filter(isMain).map((p) => (
        <SourceRow key={p.name} p={p} data={data} />
      ))}
    </GroupCard>
  );
}

function SourceRow({ p, data }: { p: ProviderStatus; data: ProvidersOut }) {
  const save = useSaveProviders();
  const test = useTestProvider();
  const [editing, setEditing] = useState(false);
  const off = data.disabled.includes(p.name) || !p.enabled;
  const conn = providerConn(p, off);
  const fields = PROVIDER_CREDENTIAL_FIELDS[p.name] ?? [];
  const known = isSettingKey(p.name) && SOURCES.includes(p.name);
  const name = p.label || providerLabel(p.name);
  const help =
    p.name === MAIN_SOURCE
      ? `Your main source for films, TV and anime. ${conn.needsSetup ? 'Needs a free key from themoviedb.org.' : ''}`.trim()
      : known
        ? undefined
        : p.requires_key
          ? 'Needs a key.'
          : 'No key needed.';
  const setOff = (turnOff: boolean) =>
    void save(
      { disabled: turnOff ? [...new Set([...data.disabled, p.name])] : data.disabled.filter((n) => n !== p.name) },
      `${name}, ${turnOff ? 'off' : 'on'}`,
    );

  return (
    <ConnRow
      // The demo's made-up catalogue has no entry of its own; it sits after TVmaze, the row links should find.
      row={known ? (p.name as SettingKey) : 'tvmaze'}
      part={known ? undefined : p.name}
      label={known ? undefined : name}
      help={help}
      tone={conn.tone}
      status={conn.status}
      detail={
        <>
          {conn.tone === 'danger' && (
            <div className="text-[15px]">
              <p className="text-danger">{sourceProblem(name, p.last_error)}</p>
              {p.last_error && <p className="mt-1 font-mono text-[13px] text-muted [overflow-wrap:anywhere]">{p.last_error}</p>}
            </div>
          )}
          {editing && (
            <CredentialsForm
              name={name}
              fields={fields}
              stored={data.credentials}
              onDone={() => setEditing(false)}
              onSaved={() => test.mutate(p.name)}
            />
          )}
        </>
      }
      buttons={
        <>
          {!conn.needsSetup && !off && (
            <Button size="xl" aria-label={`Test ${name}`} loading={test.isPending} onClick={() => test.mutate(p.name)}>
              Test
            </Button>
          )}
          {fields.length > 0 && !editing && (
            <Button
              size="xl"
              variant={conn.tone === 'warning' ? 'primary' : 'secondary'}
              aria-label={`${conn.needsSetup ? 'Set up' : 'Change the key for'} ${name}`}
              onClick={() => setEditing(true)}
            >
              {conn.needsSetup ? (p.name === 'anidb' ? 'Set up' : 'Add key') : p.name === 'anidb' ? 'Edit' : 'Change key'}
            </Button>
          )}
          {!conn.needsSetup && (
            <Button size="xl" aria-label={`Turn ${off ? 'on' : 'off'} ${name}`} onClick={() => setOff(!off)}>
              {off ? 'Turn on' : 'Turn off'}
            </Button>
          )}
        </>
      }
    />
  );
}
