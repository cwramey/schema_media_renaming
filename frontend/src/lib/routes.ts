/** Where pages live, and where retired links go. */

/** Settings topics (`/settings#folders`), in menu order. */
export const SETTINGS_TOPICS = ['folders', 'names', 'asking', 'moving', 'connections', 'account'] as const;
export type SettingsTopic = (typeof SETTINGS_TOPICS)[number];

/** Section anchors of the earlier one-page Settings → the topic that holds those options now. */
const OLD_SECTIONS: Readonly<Record<string, SettingsTopic>> = {
  naming: 'names',
  matching: 'asking',
  files: 'asking',
  downloads: 'connections',
};

const TAB_TO_TOPIC: Readonly<Record<string, SettingsTopic>> = {
  general: 'folders',
  providers: 'connections',
  'media-servers': 'connections',
  mediaservers: 'connections',
  automation: 'connections',
  account: 'account',
  about: 'account',
};

/** Link to a topic, optionally to one setting in it (`/settings#asking/sure`). */
export function topicLink(topic: SettingsTopic, row?: string): string {
  return `/settings#${topic}${row ? `/${row}` : ''}`;
}

/** "#asking/sure" → the topic and the setting to show; `topic` is null for anything unknown. */
export function parseTopicHash(hash: string): { topic: SettingsTopic | null; row: string | null } {
  let text = hash.replace(/^#/, '');
  try {
    text = decodeURIComponent(text);
  } catch {
    /* a stray % in a hand-typed link */
  }
  const [name, row] = text.split('/', 2);
  const topic = (SETTINGS_TOPICS as readonly string[]).includes(name) ? (name as SettingsTopic) : (OLD_SECTIONS[name] ?? null);
  return { topic, row: topic && row ? row : null };
}

/** Old `/settings/:tab` URL → the topic that holds those options (unknown tabs → the first topic). */
export function settingsTabTarget(tab: string | undefined): string {
  const topic = tab ? TAB_TO_TOPIC[tab.toLowerCase()] : undefined;
  return topic ? topicLink(topic) : '/settings';
}

/** Fixed redirects for the old top-level pages. */
export const LEGACY_REDIRECTS: Readonly<Record<string, string>> = {
  jobs: '/',
  activity: '/history',
  watch: '/settings#folders',
  formats: '/settings#names',
  import: '/?import=1',
};

/** Link to one item in the match workspace ("Search for another title"). */
export function itemLink(jobId: number, itemId: number | null | undefined): string {
  return itemId === null || itemId === undefined ? `/jobs/${jobId}` : `/jobs/${jobId}?item=${itemId}`;
}
