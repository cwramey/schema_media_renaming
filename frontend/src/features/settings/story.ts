/** "What happens to a new film", told from the current settings (pure, unit tested). */
import type { AppSettings, ConflictPolicy, MediaServerConfig, RenameMode, WatchFolderOut } from '@/api/types';
import { durationWords, listWords } from '@/lib/format';
import type { SettingsTopic } from '@/lib/routes';
import type { NamingChoice } from './mapping';

export interface StoryStep {
  id: 'land' | 'wait' | 'find' | 'move' | 'have' | 'tidy' | 'told';
  /** Topics that change this step. */
  topics: readonly SettingsTopic[];
  title: string;
  text: string;
  /** Show the example file name under the text. */
  named?: boolean;
}

const VERB: Record<RenameMode, (to: string) => string> = {
  move: (to) => `It moves the film to ${to}`,
  copy: (to) => `It copies the film to ${to}`,
  hardlink: () => 'The film shows in both places',
  keeplink: () => 'It moves the film and leaves a link',
  symlink: (to) => `It puts a link in ${to}`,
  test: () => 'It only shows what would happen',
};

const HAVE: Record<ConflictPolicy, string> = {
  skip: 'it asks you which copy to keep',
  upgrade: 'it keeps the better one',
  overwrite: 'it uses the new one and puts the old one in the trash',
  index: 'it keeps both',
  fail: 'it stops and reports a problem',
};

const NAMED: Record<NamingChoice, string> = {
  jellyfin: 'Named the way Jellyfin likes it:',
  plex: 'Named the way Plex likes it:',
  'plex-ids': 'Named the way Plex likes it:',
  emby: 'Named the way Emby likes it:',
  kodi: 'Named the way Kodi likes it:',
  default: 'Named in Schema’s own style:',
  anime: 'Named in Schema’s own style:',
  'anime-absolute': 'Named in Schema’s own style:',
  custom: 'Named with your own rule:',
};

export function storyOf(s: AppSettings, folders: readonly WatchFolderOut[], filmNames: NamingChoice): StoryStep[] {
  const folder = folders.find((f) => f.enabled);
  if (!folder) {
    return [
      {
        id: 'land',
        topics: ['folders'],
        title: 'Nothing happens',
        text: folders.length
          ? 'Watching is turned off, so new downloads stay where they are.'
          : 'Schema doesn’t know your downloads folder yet. Choose it under Folders.',
      },
    ];
  }
  const mode = folder.mode ?? s.default_mode;
  const leaves = mode === 'move' || mode === 'keeplink';
  const steps: StoryStep[] = [
    {
      id: 'land',
      topics: ['folders'],
      title: `A film lands in ${folder.path}`,
      text: folder.recursive
        ? 'Schema checks this folder and the folders inside it.'
        : 'Schema checks only this folder, not the folders inside it.',
    },
    {
      id: 'wait',
      topics: ['folders'],
      title: `Schema waits ${durationWords(folder.settle_seconds * 1000)}`,
      text: 'So it never touches a download that isn’t finished.',
    },
    folder.auto_execute
      ? {
          id: 'find',
          topics: ['asking'],
          title: 'It looks up the title and carries on',
          text: `If it is less than ${Math.round(s.min_confidence * 100)}% sure, it asks you on Home first.`,
        }
      : {
          id: 'find',
          topics: ['asking'],
          title: 'It looks up the title and asks you',
          text: 'Nothing moves until you say yes on Home.',
        },
    {
      id: 'move',
      topics: ['moving', 'names'],
      title: VERB[mode](folder.dest_root || s.library_roots.movie || 'your library'),
      text:
        mode === 'test'
          ? 'Nothing on your disk changes.'
          : folder.format_id !== null
            ? 'Named with the rule you picked for this folder.'
            : NAMED[filmNames],
      named: mode !== 'test' && folder.format_id === null,
    },
  ];
  if (mode === 'test') return steps;
  const days = s.delete_replaced_after_days ?? null;
  const goesToTrash = s.conflict_policy === 'overwrite' || s.conflict_policy === 'upgrade' || s.conflict_policy === 'skip';
  steps.push(
    {
      id: 'have',
      topics: ['asking', ...(goesToTrash && days !== null ? (['moving'] as const) : [])],
      title: 'If you already have it',
      text: `Then ${HAVE[s.conflict_policy]}.${goesToTrash && days !== null ? ` Replaced files are deleted after ${days} day${days === 1 ? '' : 's'}.` : ''}`,
    },
    {
      id: 'tidy',
      topics: ['moving'],
      title: 'It tidies up',
      text: [
        s.move_sidecars ? 'Subtitles come along.' : 'Subtitles are left behind.',
        !leaves
          ? 'Your downloads folder stays as it is.'
          : s.remove_empty_source_folders
            ? 'The empty download folder is deleted.'
            : 'The empty download folder stays.',
        leaves && (s.clean_release_folders ?? true) ? 'Leftovers are deleted a day later.' : '',
      ]
        .filter(Boolean)
        .join(' '),
    },
  );
  const told = toldStep(s.media_servers);
  return told ? [...steps, told] : steps;
}

function toldStep(servers: readonly MediaServerConfig[]): StoryStep | null {
  if (servers.length === 0) return null;
  const on = servers.filter((m) => m.enabled).map((m) => m.name);
  const base = { id: 'told', topics: ['connections'] } as const;
  if (on.length === 0) {
    const names = servers.map((m) => m.name);
    return {
      ...base,
      title: `${listWords(names)} ${names.length === 1 ? 'finds' : 'find'} it later`,
      text: `On ${names.length === 1 ? 'its' : 'their'} own schedule, because telling ${names.length === 1 ? 'it' : 'them'} is turned off.`,
    };
  }
  return {
    ...base,
    title: `${listWords(on)} ${on.length === 1 ? 'shows' : 'show'} it within seconds`,
    text: `Schema tells ${on.length === 1 ? 'it' : 'them'} that something new is there.`,
  };
}

/** Which steps read differently now, to point them out after a change (none when the whole story is new). */
export function changedSteps(before: readonly StoryStep[], now: readonly StoryStep[]): StoryStep['id'][] {
  const changed = now.filter((s) => {
    const was = before.find((b) => b.id === s.id);
    return !was || was.title !== s.title || was.text !== s.text;
  });
  return changed.length === now.length ? [] : changed.map((s) => s.id);
}
