import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api, errorMessage } from '@/api/client';
import type { MediaServerConfig, MediaServerKind, MediaServerTest } from '@/api/types';
import { SECRET_MASK } from '@/api/types';
import { Button, ConfirmDialog, Dialog, Field, Input } from '@/components/ui';
import type { Tone } from '@/lib/labels';
import { useSaveSettings } from '../api';
import { ConnRow, FIELD, GroupCard, PairsRow, Row, ToggleRow } from '../controls';
import { hostOf } from '../mapping';

const KIND_NAMES: Record<MediaServerKind, string> = { jellyfin: 'Jellyfin', plex: 'Plex', emby: 'Emby' };
const kindName = (k: string) => KIND_NAMES[k as MediaServerKind] ?? k;
const nameOf = (s: MediaServerConfig) => s.name || kindName(s.kind);

function newId() {
  return typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID().replace(/-/g, '')
    : Math.random().toString(16).slice(2).padEnd(32, '0');
}

const newServer = (kind: MediaServerKind): MediaServerConfig => ({
  id: newId(),
  kind,
  name: KIND_NAMES[kind],
  url: '',
  token: '',
  enabled: true,
  path_mappings: [],
});

/** Status of a saved media app, checked once when the page opens (and again on "Test"). */
function useServerCheck(s: MediaServerConfig) {
  return useQuery({
    queryKey: ['settings', 'media-server-check', s.id, s.url, s.token === SECRET_MASK ? 'saved' : 'unsaved'],
    queryFn: () => api.post<MediaServerTest>('/mediaservers/test', s),
    enabled: s.enabled && !!s.url && !!s.token,
    staleTime: 5 * 60_000,
    retry: false,
    meta: { silent: true },
  });
}

/** The media apps Schema tells about new files. */
export function MediaServers({ servers }: { servers: MediaServerConfig[] }) {
  const save = useSaveSettings();
  const [editing, setEditing] = useState<MediaServerConfig | null>(null);
  const hasJellyfin = servers.some((s) => s.kind === 'jellyfin');
  const kinds: MediaServerKind[] = hasJellyfin ? ['plex', 'emby', 'jellyfin'] : ['plex', 'emby'];

  const patch = (s: MediaServerConfig, changes: Partial<MediaServerConfig>, what: string) =>
    save((st) => ({ ...st, media_servers: st.media_servers.map((x) => (x.id === s.id ? { ...x, ...changes } : x)) }), what);

  const upsert = (cfg: MediaServerConfig) => {
    save(
      (st) => ({
        ...st,
        media_servers: st.media_servers.some((x) => x.id === cfg.id)
          ? st.media_servers.map((x) => (x.id === cfg.id ? cfg : x))
          : [...st.media_servers, cfg],
      }),
      cfg.name,
    );
    setEditing(null);
  };

  return (
    <GroupCard
      group="servers"
      more={
        servers.length > 0 &&
        servers.map((s) => (
          <PairsRow
            key={s.id}
            row="serverPaths"
            part={s.id}
            label={`${nameOf(s)} sees your files under a different path`}
            help={`Only needed if ${nameOf(s)} runs in its own container with other folder names.`}
            leftHead="Folder in Schema"
            rightHead={`Same folder in ${kindName(s.kind)}`}
            addLabel="Add a folder pair"
            leftPlaceholder="/media/movies"
            rightPlaceholder="/data/movies"
            value={s.path_mappings.map((m) => ({ a: m.source, b: m.target }))}
            onCommit={(rows) => patch(s, { path_mappings: rows.map((r) => ({ source: r.a, target: r.b })) }, `the ${nameOf(s)} folders`)}
          />
        ))
      }
    >
      {!hasJellyfin && (
        <ConnRow
          row="server"
          part="new"
          label="Jellyfin"
          tone="neutral"
          status="Not set up. You can do without it."
          buttons={
            <Button size="xl" onClick={() => setEditing(newServer('jellyfin'))}>
              Connect Jellyfin
            </Button>
          }
        />
      )}
      {servers.map((s) => (
        <ServerRows key={s.id} s={s} onEdit={() => setEditing(s)} patch={(changes, what) => patch(s, changes, what)} />
      ))}
      <Row row="addServer">
        {({ labelId, helpId }) => (
          <div role="group" aria-labelledby={labelId} aria-describedby={helpId} className="flex flex-wrap gap-2">
            {kinds.map((k) => (
              <Button key={k} size="xl" onClick={() => setEditing(newServer(k))}>
                Add {KIND_NAMES[k]}
              </Button>
            ))}
          </div>
        )}
      </Row>
      {editing && (
        <ServerDialog
          server={editing}
          isNew={!servers.some((s) => s.id === editing.id)}
          stored={servers.find((s) => s.id === editing.id)}
          onClose={() => setEditing(null)}
          onSave={upsert}
        />
      )}
    </GroupCard>
  );
}

function ServerRows({
  s,
  onEdit,
  patch,
}: {
  s: MediaServerConfig;
  onEdit: () => void;
  patch: (changes: Partial<MediaServerConfig>, what: string) => void;
}) {
  const save = useSaveSettings();
  const check = useServerCheck(s);
  const [confirmRemove, setConfirmRemove] = useState(false);
  const name = nameOf(s);
  const host = hostOf(s.url);

  const problem = check.isFetching ? null : check.isError ? errorMessage(check.error) : check.data && !check.data.ok ? check.data.message : null;
  const [tone, status]: [Tone, string] = check.isFetching
    ? ['info', `Checking ${host}`]
    : problem !== null
      ? ['danger', `Can’t connect to ${host}`]
      : check.data?.ok
        ? ['success', `Connected to ${host}`]
        : ['info', `Set up at ${host}`];

  return (
    <>
      <ConnRow
        row="server"
        part={s.id}
        label={name}
        tone={tone}
        status={status}
        detail={problem && <p className="text-[15px] text-danger [overflow-wrap:anywhere]">{problem}</p>}
        buttons={
          <>
            <Button size="xl" aria-label={`Test ${name}`} loading={check.isFetching} onClick={() => void check.refetch()}>
              Test
            </Button>
            <Button size="xl" aria-label={`Edit ${name}`} onClick={onEdit}>
              Edit
            </Button>
            <Button size="xl" aria-label={`Remove ${name}`} onClick={() => setConfirmRemove(true)}>
              Remove
            </Button>
          </>
        }
      />
      <ToggleRow
        row="tellServer"
        part={s.id}
        label={`Tell ${name} after every move`}
        help={`Turn it off if you want ${name} to look for new files on its own schedule.`}
        checked={s.enabled}
        onChange={(enabled) => patch({ enabled }, `telling ${name}, ${enabled ? 'on' : 'off'}`)}
      />
      <ConfirmDialog
        open={confirmRemove}
        onClose={() => setConfirmRemove(false)}
        onConfirm={() => {
          save((st) => ({ ...st, media_servers: st.media_servers.filter((x) => x.id !== s.id) }), `${name} removed`);
          setConfirmRemove(false);
        }}
        tone="danger"
        title={`Remove ${name}?`}
        description={`Schema stops telling ${name} about new files. You can add it again any time.`}
        confirmLabel="Remove"
      />
    </>
  );
}

function ServerDialog({
  server,
  isNew,
  stored,
  onClose,
  onSave,
}: {
  server: MediaServerConfig;
  isNew: boolean;
  stored: MediaServerConfig | undefined;
  onClose: () => void;
  onSave: (s: MediaServerConfig) => void;
}) {
  const [form, setForm] = useState<MediaServerConfig>(server);
  const [token, setToken] = useState('');
  const [result, setResult] = useState<MediaServerTest | null>(null);
  const [testing, setTesting] = useState(false);
  const kind = kindName(form.kind);
  const url = form.url.trim().replace(/\/+$/, '');
  const urlOk = /^https?:\/\/.+/.test(url);
  const hasSaved = !isNew && stored?.token === SECRET_MASK;
  const urlChanged = !!stored && stored.url.replace(/\/+$/, '') !== url;
  const tokenNeeded = !token.trim() && (!hasSaved || urlChanged);
  const valid = !!form.name.trim() && urlOk && !tokenNeeded;
  const cfg = (): MediaServerConfig => ({ ...form, name: form.name.trim(), url, token: token.trim() || (hasSaved ? SECRET_MASK : '') });

  const runTest = async () => {
    setTesting(true);
    try {
      setResult(await api.post<MediaServerTest>('/mediaservers/test', cfg()));
    } catch (e) {
      setResult({ ok: false, message: errorMessage(e) });
    } finally {
      setTesting(false);
    }
  };

  const tokenLabel = form.kind === 'plex' ? 'Plex token' : 'API key';
  return (
    <Dialog
      open
      onClose={onClose}
      title={isNew ? `Connect ${kind}` : `Edit ${server.name}`}
      description={`Schema tells ${kind} which folders have something new, so it only looks there.`}
      footer={
        <>
          {result && (
            <span role="status" className={`mr-auto text-[15px] ${result.ok ? 'text-success' : 'text-danger'}`}>
              {result.ok && 'Connected: '}
              {result.message}
            </span>
          )}
          <Button size="xl" variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button size="xl" loading={testing} disabled={!valid} onClick={() => void runTest()}>
            Test
          </Button>
          <Button size="xl" variant="primary" disabled={!valid} onClick={() => onSave(cfg())}>
            {isNew ? 'Add' : 'Save'}
          </Button>
        </>
      }
    >
      <form
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          if (valid) onSave(cfg());
        }}
      >
        <Field label="Name" hint="Shown in the menu and here.">
          <Input className={FIELD} value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} data-autofocus />
        </Field>
        <Field
          label="Address"
          hint={form.kind === 'plex' ? 'For example http://192.168.1.20:32400' : 'For example http://192.168.1.20:8096'}
          error={form.url && !urlOk ? 'Start with http:// or https://' : undefined}
        >
          <Input
            mono
            className={FIELD}
            value={form.url}
            placeholder="http://"
            onChange={(e) => {
              setForm((f) => ({ ...f, url: e.target.value }));
              setResult(null);
            }}
          />
        </Field>
        <Field
          label={tokenLabel}
          hint={
            hasSaved && !urlChanged
              ? 'Saved. Leave empty to keep it, or type a new one.'
              : hasSaved && urlChanged
                ? `The address changed, so enter the ${tokenLabel.toLowerCase()} again.`
                : form.kind === 'plex'
                  ? 'Your X-Plex-Token.'
                  : `Create one in ${kind} under Dashboard → API Keys.`
          }
        >
          <Input
            mono
            type="password"
            autoComplete="off"
            className={FIELD}
            value={token}
            placeholder={hasSaved ? '•••••••• (saved)' : ''}
            onChange={(e) => {
              setToken(e.target.value);
              setResult(null);
            }}
          />
        </Field>
        <button type="submit" hidden />
      </form>
    </Dialog>
  );
}
