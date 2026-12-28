import { useEffect, useMemo, useState, type ComponentType } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { ChevronRight, Search } from 'lucide-react';
import { useAuthStatus, useSettings } from '@/api/hooks';
import { cn } from '@/lib/cn';
import { useDocumentTitle } from '@/lib/hooks';
import { parseTopicHash, topicLink, type SettingsTopic } from '@/lib/routes';
import { controlBase } from '@/components/ui';
import { TOPICS } from '@/components/layout/nav';
import { PageHead, Screen } from '@/components/layout/Screen';
import { TopicNav } from '@/components/layout/SideMenu';
import { findSettings, type SettingKey } from './catalog';
import { SaveNote } from './controls';
import { StoryPanel } from './StoryPanel';
import { TargetContext } from './target';
import { AccountTopic } from './topics/AccountTopic';
import { AskingTopic } from './topics/AskingTopic';
import { ConnectionsTopic } from './topics/ConnectionsTopic';
import { FoldersTopic } from './topics/FoldersTopic';
import { MovingTopic } from './topics/MovingTopic';
import { NamesTopic } from './topics/NamesTopic';

const PAGES: Record<SettingsTopic, ComponentType> = {
  folders: FoldersTopic,
  names: NamesTopic,
  asking: AskingTopic,
  moving: MovingTopic,
  connections: ConnectionsTopic,
  account: AccountTopic,
};

/** Settings, one topic at a time (`/settings#names`), with the story of what they add up to. */
export default function SettingsPage() {
  const { hash, key: visit } = useLocation();
  const navigate = useNavigate();
  const { topic: named, row } = parseTopicHash(hash);
  const topic = named ?? 'folders';
  const info = TOPICS.find((t) => t.id === topic) ?? TOPICS[0];
  const Topic = PAGES[topic];
  useDocumentTitle(`${info.label} · Settings`);

  const [query, setQuery] = useState('');
  const found = useFound(query);
  // Every topic starts at its top, and choosing one ends the search.
  useEffect(() => {
    setQuery('');
    if (!row) document.getElementById('main')?.scrollTo({ top: 0 });
  }, [visit, topic, row]);
  const target = useMemo(() => ({ key: row, visit }), [row, visit]);

  return (
    <Screen wide className="gap-7">
      <TopicNav className="flex flex-wrap gap-1 nav:hidden" />
      <div className="flex flex-wrap items-start gap-x-8 gap-y-4">
        <div className="min-w-0 flex-[1_1_380px]">
          <PageHead title={info.label} lead={info.lead} />
        </div>
        <div className="flex w-full flex-col gap-1.5 sm:w-[300px]">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-5 w-5 -translate-y-1/2 text-muted" aria-hidden />
            <input
              type="search"
              aria-label="Find a setting"
              placeholder="Find a setting"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && found[0]) navigate(topicLink(found[0].topic, found[0].key));
              }}
              className={cn(controlBase, 'h-[46px] rounded-[10px] pl-11 pr-3.5 text-base')}
            />
          </div>
          <SaveNote />
        </div>
      </div>
      {query.trim() && <Found found={found} />}
      <TargetContext.Provider value={target}>
        <div className="flex flex-wrap items-start gap-8">
          <div className="flex min-w-0 flex-[999_1_480px] flex-col gap-9 max-sm:basis-full">
            <Topic />
          </div>
          {topic !== 'account' && <StoryPanel topic={topic} className="flex-[1_1_320px] max-sm:basis-full" />}
        </div>
      </TargetContext.Provider>
    </Screen>
  );
}

/** Settings that aren't on the page right now (no media app yet, not a demo) are not offered. */
function useFound(query: string) {
  const demo = useAuthStatus().data?.demo;
  const servers = useSettings().data?.media_servers.length ?? 0;
  return useMemo(() => {
    const hidden = new Set<SettingKey>();
    if (!demo) hidden.add('demo');
    if (servers === 0) hidden.add('tellServer').add('serverPaths');
    return findSettings(query, hidden);
  }, [query, demo, servers]);
}

function Found({ found }: { found: ReturnType<typeof findSettings> }) {
  return (
    <section aria-label="Matching settings" className="rounded-2xl bg-ink-900 p-2">
      {found.map((f) => (
        <Link
          key={f.key}
          to={topicLink(f.topic, f.key)}
          className="flex items-center gap-3 rounded-[10px] px-4 py-3 transition-colors hover:bg-ink-850"
        >
          <span className="min-w-0 flex-1">
            <span className="block font-medium">{f.label}</span>
            <span className="text-[15px] text-mid">In {TOPICS.find((t) => t.id === f.topic)?.label}</span>
          </span>
          <ChevronRight className="h-5 w-5 shrink-0 text-mid" aria-hidden />
        </Link>
      ))}
      {found.length === 0 && (
        <p className="p-4 text-mid">No setting matches that. Try a simpler word, like “trash” or “subtitles”.</p>
      )}
    </section>
  );
}
