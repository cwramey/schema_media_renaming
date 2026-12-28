import { describe, expect, it } from 'vitest';
import type { AppSettings, WatchFolderOut } from '@/api/types';
import { changedSteps, storyOf } from './story';

const settings = (over: Partial<AppSettings> = {}) =>
  ({
    default_mode: 'move',
    conflict_policy: 'skip',
    min_confidence: 0.85,
    library_roots: { movie: '/media/movies' },
    move_sidecars: true,
    remove_empty_source_folders: true,
    clean_release_folders: true,
    delete_replaced_after_days: null,
    media_servers: [{ id: 'j', kind: 'jellyfin', name: 'Jellyfin', url: 'http://jf', token: 't', enabled: true, path_mappings: [] }],
    ...over,
  }) as AppSettings;

const folder = (over: Partial<WatchFolderOut> = {}) =>
  ({
    id: 1,
    path: '/media/downloads',
    enabled: true,
    recursive: true,
    settle_seconds: 30,
    auto_execute: true,
    mode: null,
    format_id: null,
    dest_root: null,
    ...over,
  }) as WatchFolderOut;

const step = (id: string, s = settings(), f = [folder()]) => storyOf(s, f, 'jellyfin').find((x) => x.id === id);

describe('storyOf', () => {
  it('tells the default setup in order', () => {
    expect(storyOf(settings(), [folder()], 'jellyfin').map((s) => s.title)).toEqual([
      'A film lands in /media/downloads',
      'Schema waits 30 seconds',
      'It looks up the title and carries on',
      'It moves the film to /media/movies',
      'If you already have it',
      'It tidies up',
      'Jellyfin shows it within seconds',
    ]);
  });

  it('says nothing happens while watching is off or no folder is chosen', () => {
    const off = storyOf(settings(), [folder({ enabled: false })], 'plex');
    expect(off.map((x) => x.title)).toEqual(['Nothing happens']);
    expect(off[0].text).toMatch(/turned off/);
    expect(storyOf(settings(), [], 'plex')[0].text).toMatch(/doesn’t know your downloads folder/);
  });

  it('follows the first folder that is watched, with its own options', () => {
    const own = folder({ id: 2, path: '/seed', mode: 'copy', dest_root: '/other', format_id: 7, auto_execute: false });
    const f = [folder({ enabled: false }), own];
    expect(step('land', settings(), f)?.title).toBe('A film lands in /seed');
    expect(step('find', settings(), f)?.text).toBe('Nothing moves until you say yes on Home.');
    expect(step('move', settings(), f)).toMatchObject({ title: 'It copies the film to /other', named: false });
    expect(step('tidy', settings(), f)?.text).toBe('Subtitles come along. Your downloads folder stays as it is.');
  });

  it('stops after the pretend step on a test run', () => {
    expect(storyOf(settings({ default_mode: 'test' }), [folder()], 'plex').at(-1)).toMatchObject({
      id: 'move',
      title: 'It only shows what would happen',
      named: false,
    });
  });

  it('mentions when replaced files are deleted, only if anything is replaced', () => {
    expect(step('have', settings({ conflict_policy: 'overwrite', delete_replaced_after_days: 30 }))?.text).toBe(
      'Then it uses the new one and puts the old one in the trash. Replaced files are deleted after 30 days.',
    );
    expect(step('have', settings({ conflict_policy: 'index', delete_replaced_after_days: 30 }))?.text).toBe('Then it keeps both.');
  });

  it('names the media apps, told or not', () => {
    const [jf] = settings().media_servers;
    const plex = { ...jf, id: 'p', name: 'Plex' };
    expect(step('told', settings({ media_servers: [jf, plex] }))?.title).toBe('Jellyfin and Plex show it within seconds');
    expect(step('told', settings({ media_servers: [{ ...jf, enabled: false }] }))?.title).toBe('Jellyfin finds it later');
    expect(step('told', settings({ media_servers: [] }))).toBeUndefined();
  });
});

describe('changedSteps', () => {
  it('points at the steps a change rewrote', () => {
    const before = storyOf(settings(), [folder()], 'jellyfin');
    expect(changedSteps(before, before)).toEqual([]);
    expect(changedSteps(before, storyOf(settings({ default_mode: 'copy' }), [folder()], 'jellyfin'))).toEqual(['move', 'tidy']);
    expect(changedSteps(before, storyOf(settings(), [folder()], 'plex'))).toEqual(['move']);
    expect(changedSteps(storyOf(settings(), [], 'plex'), before)).toEqual([]);
  });
});
