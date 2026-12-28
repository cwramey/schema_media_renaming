import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { api, errorMessage } from '@/api/client';
import { qk } from '@/api/keys';
import { useApiKey, useRotateApiKey } from '@/api/hooks';
import type { ApiKeyOut, AppSettings, MediaKind } from '@/api/types';
import { Button, ConfirmDialog, Input } from '@/components/ui';
import { cn } from '@/lib/cn';
import { useCopy } from '@/lib/hooks';
import { toast } from '@/lib/toast';
import { useSaveSettings } from '../api';
import { FIELD, GroupCard, PairsRow, Row, SegmentedRow } from '../controls';
import { EDIT_KINDS, KIND_PLURAL, MASKED_KEY, clientSnippet, keyFileContent, type DownloadClient } from '../mapping';

const CLIENTS: { value: DownloadClient; label: string }[] = [
  { value: 'qbittorrent', label: 'qBittorrent' },
  { value: 'sabnzbd', label: 'SABnzbd' },
  { value: 'generic', label: 'Another app' },
];

const KIND_OPTIONS = EDIT_KINDS.map((k) => ({ value: k, label: KIND_PLURAL[k] }));

/** Lets the download app tell Schema about a finished download. */
export function DownloadApp({ s }: { s: AppSettings }) {
  const save = useSaveSettings();
  const qc = useQueryClient();
  const [client, setClient] = useState<DownloadClient>('qbittorrent');
  const [showSteps, setShowSteps] = useState(false);
  const [reveal, setReveal] = useState(false);
  const [confirmRotate, setConfirmRotate] = useState(false);
  const apiKey = useApiKey(reveal);
  const rotate = useRotateApiKey();
  const [copiedKey, copyKey] = useCopy();

  /** The real key, fetched on demand even while it's hidden on screen. */
  const withKey = (use: (key: string) => Promise<void>) =>
    void qc
      .fetchQuery({ queryKey: qk.apiKey, queryFn: () => api.get<ApiKeyOut>('/settings/api-key'), staleTime: Infinity })
      .then((k) => use(k.api_key))
      .catch((e: unknown) => toast.error('The key could not be copied', { description: errorMessage(e) }));

  return (
    <>
      <GroupCard
        group="client"
        more={
          <>
            <Row row="apiKey" field layout="below">
              {({ id, helpId }) => (
                <div className="flex flex-wrap gap-2">
                  <Input
                    id={id}
                    mono
                    readOnly
                    aria-describedby={helpId}
                    className={cn(FIELD, 'min-w-0 flex-[1_1_240px]')}
                    value={reveal ? (apiKey.data?.api_key ?? (apiKey.isFetching ? 'Loading' : '')) : '••••••••••••••••••••••••'}
                  />
                  <Button size="xl" aria-pressed={reveal} onClick={() => setReveal((r) => !r)}>
                    {reveal ? 'Hide' : 'Show'}
                  </Button>
                  <Button size="xl" onClick={() => withKey(copyKey)}>
                    {copiedKey ? 'Copied' : 'Copy'}
                  </Button>
                  <Button size="xl" onClick={() => setConfirmRotate(true)}>
                    Make a new key
                  </Button>
                </div>
              )}
            </Row>
            <PairsRow
              row="clientPaths"
              leftHead="Folder in your download app"
              rightHead="Same folder in Schema"
              addLabel="Add a folder pair"
              leftPlaceholder="/downloads"
              rightPlaceholder="/media/downloads"
              value={s.path_mappings.map((m) => ({ a: m.source, b: m.target }))}
              onCommit={(rows) =>
                save((st) => ({ ...st, path_mappings: rows.map((r) => ({ source: r.a, target: r.b })) }), 'the download app’s folders')
              }
            />
            <PairsRow
              row="categories"
              leftHead="Category in your download app"
              rightHead="What it holds"
              addLabel="Add a category"
              leftPlaceholder="radarr"
              rightOptions={KIND_OPTIONS}
              defaultRight="movie"
              value={Object.entries(s.category_kinds).map(([a, b]) => ({ a, b }))}
              onCommit={(rows) =>
                save(
                  (st) => ({ ...st, category_kinds: Object.fromEntries(rows.map((r) => [r.a.toLowerCase(), r.b as MediaKind])) }),
                  'the download categories',
                )
              }
            />
          </>
        }
      >
        <SegmentedRow row="client" options={CLIENTS} value={client} onChange={setClient} />
        <Row row="connect">
          {({ helpId }) => (
            <Button size="xl" aria-expanded={showSteps} aria-describedby={helpId} onClick={() => setShowSteps((o) => !o)}>
              {showSteps ? 'Hide the steps' : 'Show me how'}
            </Button>
          )}
        </Row>
        {showSteps && <Steps client={client} shownKey={reveal && apiKey.data ? apiKey.data.api_key : MASKED_KEY} withKey={withKey} />}
      </GroupCard>
      <ConfirmDialog
        open={confirmRotate}
        onClose={() => setConfirmRotate(false)}
        onConfirm={() =>
          rotate.mutate(undefined, {
            onSuccess: () => {
              setReveal(true);
              setConfirmRotate(false);
            },
          })
        }
        loading={rotate.isPending}
        tone="danger"
        title="Make a new key?"
        description="The old key stops working right away. Save the new key in your download app afterwards (its key file or environment)."
        confirmLabel="Make a new key"
      />
    </>
  );
}

function Steps({
  client,
  shownKey,
  withKey,
}: {
  client: DownloadClient;
  shownKey: string;
  withKey: (use: (key: string) => Promise<void>) => void;
}) {
  const [copiedFile, copyFile] = useCopy();
  const [copiedCode, copyCode] = useCopy();
  const origin = window.location.origin;
  const snippet = clientSnippet(client, origin, shownKey);
  return (
    <ol className="flex list-inside list-decimal flex-col gap-5 px-[22px] py-[18px] marker:font-semibold">
      {snippet.keyFile && (
        <li>
          {snippet.keyFile.where}
          <Snippet text={snippet.keyFile.content} copied={copiedFile} label="Copy the key file line" onCopy={() => withKey((key) => copyFile(keyFileContent(key)))} />
        </li>
      )}
      <li>
        {snippet.where}
        <Snippet text={snippet.code} copied={copiedCode} label="Copy the text" onCopy={() => withKey((key) => copyCode(clientSnippet(client, origin, key).code))} />
      </li>
      {shownKey === MASKED_KEY && <p className="text-[15px] text-mid">The key is hidden here. Copy puts in the real one.</p>}
    </ol>
  );
}

function Snippet({ text, copied, label, onCopy }: { text: string; copied: boolean; label: string; onCopy: () => void }) {
  return (
    <div className="mt-2 flex flex-wrap items-start gap-2">
      <pre className="min-w-0 flex-[1_1_300px] whitespace-pre-wrap rounded-[10px] bg-ink-950 px-4 py-3 font-mono text-sm leading-[1.55] [overflow-wrap:anywhere]">
        {text}
      </pre>
      <Button size="xl" aria-label={label} onClick={onCopy}>
        {copied ? 'Copied' : 'Copy'}
      </Button>
    </div>
  );
}
