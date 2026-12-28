import { useRef, useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { errorMessage, isApiError } from '@/api/client';
import { useAuthStatus, useChangePassword, useDemoReset, useHealth, useLogout, useLogoutAll } from '@/api/hooks';
import { Button, ConfirmDialog, Dialog, Field } from '@/components/ui';
import { PasswordInput } from '@/features/auth/AuthPages';
import { useTheme, type ThemePref } from '@/lib/theme';
import { toast } from '@/lib/toast';
import { downloadJson, fetchBackup, invalidateAllSettings, restoreBackup } from '../api';
import { ConnRow, Group, GroupCard, Row, SegmentedRow, ToggleRow } from '../controls';
import { backupFileName, looksLikeBackup } from '../mapping';

const THEMES: { value: ThemePref; label: string }[] = [
  { value: 'system', label: 'Same as this device' },
  { value: 'dark', label: 'Dark' },
  { value: 'light', label: 'Light' },
];

export function AccountTopic() {
  const { data: auth } = useAuthStatus();
  const { pref, setPref } = useTheme();
  return (
    <>
      <Group group="signin">
        <GroupCard group="signin">
          {auth && !auth.auth_enabled ? (
            <Row
              row="password"
              help="Sign-in is turned off on this server (SCHEMA_AUTH=disabled), so there is no password to change and nobody to sign out."
            >
              {() => null}
            </Row>
          ) : (
            <>
              <PasswordRow username={auth?.username ?? null} />
              <SessionsRow />
            </>
          )}
        </GroupCard>
      </Group>
      <Group group="app">
        <GroupCard group="app">
          <SegmentedRow row="theme" options={THEMES} value={pref} onChange={setPref} />
          <BackupRows />
          <AboutRow />
          {auth?.demo && <DemoRow />}
        </GroupCard>
      </Group>
    </>
  );
}

/* ------------------------------------------------------------------ password */

function PasswordRow({ username }: { username: string | null }) {
  const [open, setOpen] = useState(false);
  return (
    <Row row="password">
      {({ helpId }) => (
        <>
          <Button size="xl" aria-describedby={helpId} onClick={() => setOpen(true)}>
            Change password
          </Button>
          {open && <ChangePasswordDialog username={username} onClose={() => setOpen(false)} />}
        </>
      )}
    </Row>
  );
}

function ChangePasswordDialog({ username, onClose }: { username: string | null; onClose: () => void }) {
  const change = useChangePassword();
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [confirm, setConfirm] = useState('');
  const [touched, setTouched] = useState(false);
  const tooShort = next.length < 8;
  const mismatch = confirm.length > 0 && confirm !== next;

  const submit = (e?: FormEvent) => {
    e?.preventDefault();
    setTouched(true);
    if (!current || tooShort || confirm !== next) return;
    change.mutate({ current_password: current, new_password: next }, { onSuccess: onClose });
  };

  return (
    <Dialog
      open
      onClose={onClose}
      title="Change password"
      description={`${username ? `Signed in as ${username}. ` : ''}Changing it signs out every other browser and phone.`}
      footer={
        <>
          <Button size="xl" variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button size="xl" variant="primary" loading={change.isPending} onClick={() => submit()}>
            Change password
          </Button>
        </>
      }
    >
      <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
        <input type="text" name="username" autoComplete="username" value={username ?? ''} readOnly hidden />
        <Field label="Current password" error={touched && !current ? 'Required' : undefined}>
          <PasswordInput value={current} onChange={setCurrent} autoComplete="current-password" invalid={touched && !current} />
        </Field>
        <Field label="New password" hint="At least 8 characters." error={touched && tooShort ? 'At least 8 characters' : undefined}>
          <PasswordInput value={next} onChange={setNext} autoComplete="new-password" invalid={touched && tooShort} />
        </Field>
        <Field label="Type the new password again" error={mismatch ? 'The passwords don’t match' : undefined}>
          <PasswordInput value={confirm} onChange={setConfirm} autoComplete="new-password" invalid={mismatch} />
        </Field>
        {change.isError && (
          <p role="alert" className="rounded-lg bg-tint-danger px-3 py-2 text-sm text-danger">
            {isApiError(change.error) && change.error.isUnauthorized ? 'The current password is wrong.' : errorMessage(change.error)}
          </p>
        )}
        <button type="submit" hidden />
      </form>
    </Dialog>
  );
}

/* ------------------------------------------------------------------ sessions */

function SessionsRow() {
  const logout = useLogout();
  const logoutAll = useLogoutAll();
  const navigate = useNavigate();
  const [confirm, setConfirm] = useState(false);
  const leave = () => navigate('/login', { replace: true });
  return (
    <Row row="sessions">
      {({ labelId, helpId }) => (
        <div role="group" aria-labelledby={labelId} aria-describedby={helpId} className="flex flex-wrap gap-2">
          <Button size="xl" loading={logout.isPending} onClick={() => logout.mutate(undefined, { onSuccess: leave })}>
            Sign out
          </Button>
          <Button size="xl" onClick={() => setConfirm(true)}>
            Sign out everywhere
          </Button>
          <ConfirmDialog
            open={confirm}
            onClose={() => setConfirm(false)}
            onConfirm={() => logoutAll.mutate(undefined, { onSuccess: leave, onSettled: () => setConfirm(false) })}
            loading={logoutAll.isPending}
            tone="danger"
            title="Sign out everywhere?"
            description="Every browser and phone signed in to Schema, including this one, is signed out and has to sign in again."
            confirmLabel="Sign out everywhere"
          />
        </div>
      )}
    </Row>
  );
}

/* ------------------------------------------------------------------ backup & restore */

function BackupRows() {
  const qc = useQueryClient();
  const fileRef = useRef<HTMLInputElement>(null);
  const [keys, setKeys] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [pending, setPending] = useState<{ name: string; data: unknown; created?: string } | null>(null);
  const [restoring, setRestoring] = useState(false);

  const download = async () => {
    setDownloading(true);
    try {
      downloadJson(await fetchBackup(keys), backupFileName());
    } catch (e) {
      toast.error('The backup could not be made', { description: errorMessage(e) });
    } finally {
      setDownloading(false);
    }
  };

  const pick = async (file: File | undefined) => {
    if (!file) return;
    try {
      const data: unknown = JSON.parse(await file.text());
      if (!looksLikeBackup(data)) throw new Error('This file isn’t a Schema settings backup.');
      setPending({ name: file.name, data, created: typeof data.created_at === 'string' ? data.created_at : undefined });
    } catch (e) {
      toast.error('That file could not be read', {
        description: e instanceof SyntaxError ? 'This file isn’t a Schema settings backup.' : errorMessage(e),
      });
    } finally {
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  const restore = async () => {
    if (!pending) return;
    setRestoring(true);
    try {
      const r = await restoreBackup(pending.data);
      const parts = [
        r.app && 'app settings',
        r.providers && 'title sources',
        r.watch_folders > 0 && `${r.watch_folders} downloads folder${r.watch_folders === 1 ? '' : 's'}`,
        r.formats > 0 && `${r.formats} naming rule${r.formats === 1 ? '' : 's'}`,
      ].filter(Boolean);
      toast.success('Settings restored', { description: parts.length ? `Restored ${parts.join(', ')}.` : 'Nothing needed changing.' });
      setPending(null);
    } catch (e) {
      toast.error('The backup could not be restored', { description: errorMessage(e) });
    } finally {
      setRestoring(false);
      invalidateAllSettings(qc);
    }
  };

  return (
    <>
      <Row row="backup">
        {({ helpId }) => (
          <Button size="xl" aria-describedby={helpId} loading={downloading} onClick={() => void download()}>
            Download backup
          </Button>
        )}
      </Row>
      <ToggleRow
        row="backupKeys"
        checked={keys}
        onChange={setKeys}
        help={
          keys
            ? 'Keep the file somewhere private: anyone who has it can use your keys.'
            : 'Now they are left out, and you would enter them again after restoring.'
        }
      />
      <Row row="restore">
        {({ helpId }) => (
          <>
            <Button size="xl" aria-describedby={helpId} onClick={() => fileRef.current?.click()}>
              Restore from a file
            </Button>
            <input
              ref={fileRef}
              type="file"
              accept="application/json,.json"
              className="hidden"
              aria-hidden
              tabIndex={-1}
              onChange={(e) => void pick(e.target.files?.[0])}
            />
            <ConfirmDialog
              open={!!pending}
              onClose={() => setPending(null)}
              onConfirm={() => void restore()}
              loading={restoring}
              title="Restore these settings?"
              description="Your current settings are replaced by the ones in the file. Downloads folders with the same path are updated, others are added. Keys left out of the file stay as they are."
              confirmLabel="Restore"
            >
              {pending && (
                <p className="text-[15px] text-mid [overflow-wrap:anywhere]">
                  {pending.name}
                  {pending.created && `, made ${new Date(pending.created).toLocaleString()}`}
                </p>
              )}
            </ConfirmDialog>
          </>
        )}
      </Row>
    </>
  );
}

/* ------------------------------------------------------------------ about */

function AboutRow() {
  const health = useHealth();
  const { data: auth } = useAuthStatus();
  const commit = health.data?.commit ? health.data.commit.slice(0, 7) : null;
  const version = `Version ${health.data?.version ?? auth?.version ?? 'unknown'}${commit ? ` (${commit})` : ''}`;
  const ok = health.data?.status === 'ok';
  return (
    <ConnRow
      row="about"
      tone={health.isPending ? 'neutral' : health.isError ? 'danger' : ok ? 'success' : 'warning'}
      status={
        health.isPending
          ? 'Checking'
          : health.isError
            ? `${version}. Can’t reach the server.`
            : `${version}. ${ok ? 'The server is healthy.' : `The server says: ${health.data?.status ?? 'unknown'}.`}`
      }
      buttons={
        <Button size="xl" loading={health.isFetching} onClick={() => void health.refetch()}>
          Check again
        </Button>
      }
    />
  );
}

function DemoRow() {
  const reset = useDemoReset();
  const [confirm, setConfirm] = useState(false);
  return (
    <Row row="demo">
      {({ helpId }) => (
        <>
          <Button size="xl" aria-describedby={helpId} onClick={() => setConfirm(true)}>
            Reset demo
          </Button>
          <ConfirmDialog
            open={confirm}
            onClose={() => setConfirm(false)}
            onConfirm={() => reset.mutate(undefined, { onSettled: () => setConfirm(false) })}
            loading={reset.isPending}
            tone="danger"
            title="Reset the demo library?"
            description="Demo folders are recreated from scratch. Only files under the demo directory are affected."
            confirmLabel="Reset demo"
          />
        </>
      )}
    </Row>
  );
}
