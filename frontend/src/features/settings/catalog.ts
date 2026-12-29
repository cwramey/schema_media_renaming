/**
 * Every setting on the Settings page, in page order: its name, what it does in plain words, and
 * where it sits. The rows show these texts and "Find a setting" searches them, so both always agree.
 */
import { SETTINGS_TOPICS, type SettingsTopic } from '@/lib/routes';

export interface GroupInfo {
  topic: SettingsTopic;
  title: string;
  desc?: string;
  /** What the folded "More options" hold. */
  more?: string;
}

export const GROUPS = {
  arrive: {
    topic: 'folders',
    title: 'New downloads arrive here',
    desc: 'Schema watches this folder and picks up every finished video.',
    more: 'Subfolders, waiting time, what arrives here, a second folder',
  },
  library: {
    topic: 'folders',
    title: 'Finished files go here',
    desc: 'Usually the same folders your media app shows.',
    more: 'Which folders Schema is allowed to touch',
  },
  naming: {
    topic: 'names',
    title: 'Match the app you watch with',
    desc: 'Each app reads folder names a little differently.',
    more: 'Different names for films, TV or anime, your own naming rule',
  },
  titles: { topic: 'names', title: 'Titles and folders' },
  arrives: { topic: 'asking', title: 'When a new file arrives' },
  have: {
    topic: 'asking',
    title: 'When you already have it',
    desc: 'A new file turns up for a film or episode that is already in your library.',
  },
  leave: { topic: 'asking', title: 'Files to leave alone', more: 'Damaged downloads, video details, file types' },
  getting: { topic: 'moving', title: 'Getting files into your library' },
  cleanup: { topic: 'moving', title: 'Cleaning up', more: 'When solved problems leave Home' },
  sources: {
    topic: 'connections',
    title: 'Where titles come from',
    desc: 'Schema looks up every file here to find its proper name.',
    more: 'TheTVDB, AniDB, Trakt, TVmaze, which one to ask first',
  },
  servers: {
    topic: 'connections',
    title: 'Where you watch',
    desc: 'Schema tells your media app about new files, so they show up within seconds.',
    more: 'Different folder paths in your media app',
  },
  client: {
    topic: 'connections',
    title: 'Your download app',
    desc: 'Optional. Your download app can tell Schema the moment something finishes, so there is no wait.',
    more: 'Secret key, different folder paths, categories',
  },
  signin: { topic: 'account', title: 'Signing in' },
  app: { topic: 'account', title: 'This app' },
} as const satisfies Record<string, GroupInfo>;

export type GroupKey = keyof typeof GROUPS;
export const groupInfo = (key: GroupKey): GroupInfo => GROUPS[key];

export interface SettingInfo {
  group: GroupKey;
  label: string;
  help: string;
  /** Folded away under "More options". */
  more?: boolean;
  /** Other words people search for (choices, technical names). */
  words?: string;
}

export const SETTINGS = {
  /* ---------------------------------------------------------------- folders */
  downloads: { group: 'arrive', label: 'Downloads folder', help: 'Choose the folder your download app saves to.', words: 'watch path' },
  watch: { group: 'arrive', label: 'Watch this folder', help: 'Turn it off to pause Schema. Nothing is moved while it is off.', words: 'pause stop' },
  scan: { group: 'arrive', label: 'Check for files now', help: 'Looks through the folder right away.', words: 'scan' },
  recursive: {
    group: 'arrive', more: true, label: 'Look inside subfolders',
    help: 'Most downloads arrive in a folder of their own, so leave this on.', words: 'recursive',
  },
  wait: {
    group: 'arrive', more: true, label: 'Wait after a file stops changing',
    help: 'Gives a download time to finish. Files your download app marks as unfinished are always ignored.',
    words: 'settle seconds minutes delay time',
  },
  kind: {
    group: 'arrive', more: true, label: 'What arrives in this folder',
    help: 'Pick one only if the folder never holds anything else.', words: 'films movies tv anime mix type auto detect',
  },
  folderMode: {
    group: 'arrive', more: true, label: 'Move files from this folder differently',
    help: 'For example Copy, for a folder you keep sharing from.', words: 'copy hardlink symlink seed',
  },
  folderNames: {
    group: 'arrive', more: true, label: 'Name files from this folder differently',
    help: 'Use one of your own naming rules for everything that arrives here.', words: 'format formula',
  },
  folderDest: {
    group: 'arrive', more: true, label: 'Send everything from this folder to one place',
    help: 'Leave empty to use the Movies, TV and Anime folders below.', words: 'destination',
  },
  removeFolder: {
    group: 'arrive', more: true, label: 'Remove this folder',
    help: 'Schema stops watching it and forgets its options. The files in it stay where they are.', words: 'delete',
  },
  addFolder: {
    group: 'arrive', more: true, label: 'Add another downloads folder',
    help: 'Each folder can have its own options.', words: 'second watch new',
  },
  movies: { group: 'library', label: 'Movies', help: 'Each film gets its own folder inside.', words: 'films library folder' },
  tv: { group: 'library', label: 'TV shows', help: 'Sorted into a folder per show and season.', words: 'series library folder' },
  anime: {
    group: 'library', label: 'Anime',
    help: 'Kept apart, because anime episodes are often numbered differently.', words: 'library folder',
  },
  allowed: {
    group: 'library', more: true, label: 'Folders Schema may touch',
    help: 'A safety fence. Schema never opens, moves or deletes anything outside these folders.', words: 'allowed roots permission security',
  },

  /* ---------------------------------------------------------------- names */
  app: {
    group: 'naming', label: 'I watch with',
    help: 'Sets the right names for films, TV and anime in one go.', words: 'jellyfin plex emby kodi preset format',
  },
  quality: {
    group: 'naming', label: 'Add resolution and codecs to file names',
    help: 'For example [1080p x265 DDP], read from the file itself. Files already in your library keep their names.',
    words: 'quality video audio codec 4k 1080p 2160p x264 x265 hevc aac dts tag',
  },
  preview: { group: 'naming', label: 'What that looks like', help: 'The name as it was downloaded, then the name Schema gives it.', words: 'example' },
  filmNames: {
    group: 'naming', more: true, label: 'Films are named for',
    help: 'Use this if you watch films in a different app.', words: 'movies jellyfin plex emby kodi tmdb id',
  },
  tvNames: {
    group: 'naming', more: true, label: 'TV shows are named for',
    help: 'Sets the show folder, season folders and episode names.', words: 'series jellyfin plex emby kodi',
  },
  animeNames: {
    group: 'naming', more: true, label: 'Anime is named for',
    help: 'Long-running series can count episodes 1 to 500 instead of by season.', words: 'absolute numbering jellyfin plex emby kodi',
  },
  formula: {
    group: 'naming', more: true, label: 'Write your own naming rule',
    help: 'For experts. Shows a live preview while you type.', words: 'custom formula format editor filebot',
  },
  language: { group: 'titles', label: 'Language for titles', help: 'Used when a translated title exists.', words: 'english japanese german translation' },
  inPlace: {
    group: 'titles', label: 'Rename a film’s folder instead of making a new one',
    help: 'Faster, and keeps any extras you put in there.', words: 'existing in place',
  },

  /* ---------------------------------------------------------------- when to ask you */
  auto: {
    group: 'arrives', label: 'What should Schema do when it recognizes a file?',
    help: '', words: 'automatic rename move by itself show me first review approve',
  },
  sure: {
    group: 'arrives', label: 'How sure does it have to be?',
    help: 'Below this, the file waits for your answer on Home.', words: 'confidence percent strict balanced relaxed match',
  },
  conflict: {
    group: 'have', label: 'What should happen?',
    help: '', words: 'already exists duplicate conflict ask me keep better replace overwrite both stop copy',
  },
  samples: { group: 'leave', label: 'Skip sample clips', help: 'Short previews that come with some downloads.', words: 'preview' },
  extras: {
    group: 'leave', label: 'Skip trailers and bonus clips',
    help: 'So a behind-the-scenes clip is never mistaken for the film.', words: 'extras featurettes openings endings',
  },
  crc: {
    group: 'leave', more: true, label: 'Check for damaged downloads',
    help: 'Some file names carry a code to check against. If it doesn’t match, Schema asks you first.', words: 'crc checksum broken',
  },
  probe: {
    group: 'leave', more: true, label: 'Look inside the video file',
    help: 'Reads picture quality and sound, so Schema can tell which copy is better.', words: 'ffprobe resolution codec hdr audio',
  },
  videoTypes: {
    group: 'leave', more: true, label: 'Files that count as videos',
    help: 'Anything ending in these is matched and moved.', words: 'extensions mkv mp4 file types',
  },
  companionTypes: {
    group: 'leave', more: true, label: 'Files that travel with a video',
    help: 'Subtitles and info files.', words: 'extensions srt nfo sidecar companion',
  },
  ignore: {
    group: 'leave', more: true, label: 'Always ignore',
    help: 'Unfinished downloads and temporary files.', words: 'patterns part tmp exclude',
  },

  /* ---------------------------------------------------------------- moving and cleanup */
  mode: {
    group: 'getting', label: 'What should happen to the downloaded file?',
    help: '', words: 'move copy hardlink symlink keep link test run torrent seeding sharing space',
  },
  subtitles: {
    group: 'getting', label: 'Bring subtitles along',
    help: 'Subtitles and info files move with their video and get the same name.', words: 'srt nfo sidecar',
  },
  emptyFolders: {
    group: 'cleanup', label: 'Delete the empty download folder',
    help: 'Once the video has moved out and nothing is left inside.', words: 'remove clean',
  },
  leftovers: {
    group: 'cleanup', label: 'Clear out leftovers',
    help: 'Pictures, text files and extras left in a finished download folder are set aside, then deleted a day later.', words: 'clean release',
  },
  replaced: {
    group: 'cleanup', label: 'Delete replaced files',
    help: 'When a new copy replaces an old one, the old one waits in the trash so you can undo. After it is deleted, Undo can’t bring it back.',
    words: 'trash days never',
  },
  solved: {
    group: 'cleanup', more: true, label: 'Clear solved problems from Home',
    help: 'They always stay in History.', words: 'errors questions',
  },

  /* ---------------------------------------------------------------- connections */
  tmdb: { group: 'sources', label: 'The Movie Database (TMDb)', help: 'Your main source for films, TV and anime.', words: 'api key token titles' },
  tvdb: { group: 'sources', more: true, label: 'TheTVDB', help: 'Better episode titles for TV. Needs a free key from thetvdb.com.', words: 'api key pin' },
  anidb: { group: 'sources', more: true, label: 'AniDB', help: 'The most accurate source for anime. Needs a free registration at anidb.net.', words: 'client' },
  trakt: { group: 'sources', more: true, label: 'Trakt', help: 'A backup for films and TV. Needs a Trakt client ID.', words: 'api key' },
  tvmaze: { group: 'sources', more: true, label: 'TVmaze', help: 'A free backup for TV. No key needed.' },
  order: {
    group: 'sources', more: true, label: 'Which source to ask first',
    help: 'If the first can’t find a match, Schema tries the next. Set it for films, TV and anime.', words: 'priority provider order',
  },
  server: { group: 'servers', label: 'Your media app', help: 'The app where your library shows up.', words: 'jellyfin plex emby server token api key' },
  tellServer: {
    group: 'servers', label: 'Tell it after every move',
    help: 'Turn it off if your media app should look for new files on its own schedule.', words: 'refresh scan jellyfin plex emby',
  },
  addServer: { group: 'servers', label: 'Add another app', help: 'Schema can tell Plex and Emby too.', words: 'jellyfin media server' },
  serverPaths: {
    group: 'servers', more: true, label: 'Your media app sees your files under a different path',
    help: 'Only needed if it runs in its own container with other folder names.', words: 'path mapping docker jellyfin plex emby',
  },
  client: { group: 'client', label: 'Which app do you use?', help: '', words: 'qbittorrent sabnzbd download client' },
  connect: {
    group: 'client', label: 'Connect it',
    help: 'Shows the exact text to paste into your download app, step by step.', words: 'webhook hook command qbittorrent sabnzbd sonarr radarr',
  },
  apiKey: {
    group: 'client', more: true, label: 'Secret key',
    help: 'Your download app uses this to talk to Schema. Making a new key stops the old one.', words: 'api key rotate',
  },
  clientPaths: {
    group: 'client', more: true, label: 'Your download app uses a different path',
    help: 'Only needed if it runs in its own container.', words: 'path mapping docker',
  },
  categories: {
    group: 'client', more: true, label: 'Download categories',
    help: 'Tell Schema what each category in your download app holds.', words: 'label tag radarr sonarr',
  },

  /* ---------------------------------------------------------------- account and app */
  password: { group: 'signin', label: 'Password', help: 'Changing it signs out every other browser and phone.', words: 'change login' },
  sessions: {
    group: 'signin', label: 'Signed-in devices',
    help: 'If you think someone else has access, sign out everywhere.', words: 'log out logout sessions',
  },
  theme: { group: 'app', label: 'Appearance', help: 'Saved in this browser only.', words: 'theme dark light colors mode' },
  backup: { group: 'app', label: 'Back up your settings', help: 'One file with every setting. Use it to set Schema up again.', words: 'download export' },
  backupKeys: { group: 'app', label: 'Include keys in the backup', help: 'Keep the file somewhere private if you turn this on.', words: 'secrets tokens' },
  restore: { group: 'app', label: 'Restore a backup', help: 'Replaces your current settings with the ones in the file.', words: 'import upload' },
  about: { group: 'app', label: 'About Schema', help: 'Which version this is, and whether the server is healthy.', words: 'version health commit' },
  demo: { group: 'app', label: 'Demo library', help: 'Rebuilds the made-up demo folders from scratch.', words: 'reset' },
} as const satisfies Record<string, SettingInfo>;

export type SettingKey = keyof typeof SETTINGS;
export const settingInfo = (key: SettingKey): SettingInfo => SETTINGS[key];
export const isSettingKey = (key: string | null): key is SettingKey => !!key && Object.prototype.hasOwnProperty.call(SETTINGS, key);

/** Whether the setting sits under a group's "More options" (then a link to it has to open them). */
export const isFolded = (key: string | null, group: GroupKey): boolean =>
  isSettingKey(key) && settingInfo(key).group === group && settingInfo(key).more === true;

export interface FoundSetting {
  key: SettingKey;
  label: string;
  topic: SettingsTopic;
}

const fold = (s: string) => s.toLowerCase().replace(/’/g, "'");

/** "Find a setting": every word has to appear; matches in the name come first. */
export function findSettings(query: string, hidden: ReadonlySet<SettingKey> = new Set(), max = 8): FoundSetting[] {
  const words = fold(query).split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  const hits: (FoundSetting & { rank: number })[] = [];
  for (const key of Object.keys(SETTINGS) as SettingKey[]) {
    if (hidden.has(key)) continue;
    const s = settingInfo(key);
    const g = groupInfo(s.group);
    const label = fold(s.label);
    const all = fold(`${s.label} ${s.help} ${s.words ?? ''} ${g.title}`);
    if (!words.every((w) => all.includes(w))) continue;
    const rank = label.startsWith(words[0]) ? 0 : words.every((w) => label.includes(w)) ? 1 : 2;
    hits.push({ key, label: s.label, topic: g.topic, rank });
  }
  const order = (h: FoundSetting) => SETTINGS_TOPICS.indexOf(h.topic);
  return hits
    .sort((a, b) => a.rank - b.rank || order(a) - order(b))
    .slice(0, max)
    .map(({ key, label, topic }) => ({ key, label, topic }));
}
