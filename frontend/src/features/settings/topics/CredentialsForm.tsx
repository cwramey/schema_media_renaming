import { useState, type FormEvent } from 'react';
import { SECRET_MASK } from '@/api/types';
import { Button, Field, Input } from '@/components/ui';
import { useSaveProviders } from '../api';
import { FIELD } from '../controls';

/** Key fields of a title source, opened by "Add key" / "Change key". */
export function CredentialsForm({
  name,
  fields,
  stored,
  onDone,
  onSaved,
}: {
  name: string;
  fields: { field: string; label: string; secret: boolean }[];
  stored: Record<string, string | null>;
  onDone: () => void;
  onSaved: () => void;
}) {
  const save = useSaveProviders();
  const [values, setValues] = useState<Record<string, string>>(() =>
    Object.fromEntries(fields.map((f) => [f.field, stored[f.field] && stored[f.field] !== SECRET_MASK ? String(stored[f.field]) : ''])),
  );
  const [busy, setBusy] = useState(false);
  const hasStored = fields.some((f) => stored[f.field] !== null && stored[f.field] !== undefined);

  const send = async (credentials: Record<string, string | null>) => {
    setBusy(true);
    const ok = await save({ credentials }, `your key for ${name}`);
    setBusy(false);
    if (ok) onDone();
    return !!ok;
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const credentials: Record<string, string | null> = {};
    for (const f of fields) {
      const v = values[f.field].trim();
      if (f.secret) {
        // Blank secret = keep what's saved.
        if (v) credentials[f.field] = v;
      } else if (v !== (stored[f.field] ?? '')) {
        credentials[f.field] = v || null;
      }
    }
    if (Object.keys(credentials).length === 0) onDone();
    else if (await send(credentials)) onSaved();
  };

  return (
    <form onSubmit={(e) => void submit(e)} className="flex flex-col gap-4 rounded-xl bg-ink-950 p-4">
      {fields.map((f, i) => {
        const saved = stored[f.field] === SECRET_MASK;
        return (
          <Field key={f.field} label={f.label} hint={saved ? 'Saved. Leave empty to keep it, or type a new one.' : undefined}>
            <Input
              mono
              type={f.secret ? 'password' : f.field === 'anidb_client_version' ? 'number' : 'text'}
              autoComplete="off"
              autoFocus={i === 0}
              spellCheck={false}
              className={FIELD}
              value={values[f.field]}
              placeholder={saved ? '•••••••• (saved)' : ''}
              onChange={(e) => setValues((v) => ({ ...v, [f.field]: e.target.value }))}
            />
          </Field>
        );
      })}
      <p className="text-sm text-muted">Keys set with environment variables (like TMDB_API_KEY) are used instead of what you save here.</p>
      <div className="flex flex-wrap gap-2">
        <Button type="submit" size="xl" variant="primary" loading={busy}>
          Save
        </Button>
        <Button size="xl" variant="subtle" onClick={onDone} disabled={busy}>
          Cancel
        </Button>
        {hasStored && (
          <Button
            size="xl"
            variant="danger"
            className="ml-auto"
            disabled={busy}
            onClick={() => void send(Object.fromEntries(fields.map((f) => [f.field, null])))}
          >
            Remove key
          </Button>
        )}
      </div>
    </form>
  );
}
