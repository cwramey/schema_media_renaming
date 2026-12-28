import { describe, expect, it } from 'vitest';
import { itemLink, LEGACY_REDIRECTS, parseTopicHash, settingsTabTarget, topicLink } from './routes';

describe('settingsTabTarget', () => {
  it('maps every old settings tab to the topic that holds its options', () => {
    expect(settingsTabTarget('general')).toBe('/settings#folders');
    expect(settingsTabTarget('providers')).toBe('/settings#connections');
    expect(settingsTabTarget('media-servers')).toBe('/settings#connections');
    expect(settingsTabTarget('mediaservers')).toBe('/settings#connections');
    expect(settingsTabTarget('automation')).toBe('/settings#connections');
    expect(settingsTabTarget('account')).toBe('/settings#account');
    expect(settingsTabTarget('about')).toBe('/settings#account');
    expect(settingsTabTarget('General')).toBe('/settings#folders');
  });

  it('sends anything else to the start of Settings', () => {
    expect(settingsTabTarget('nope')).toBe('/settings');
    expect(settingsTabTarget(undefined)).toBe('/settings');
  });
});

describe('settings topics', () => {
  it('reads a topic, and the setting to show in it', () => {
    expect(parseTopicHash('#names')).toEqual({ topic: 'names', row: null });
    expect(parseTopicHash(topicLink('asking', 'set-confidence').replace('/settings', ''))).toEqual({
      topic: 'asking',
      row: 'set-confidence',
    });
    expect(parseTopicHash('')).toEqual({ topic: null, row: null });
    expect(parseTopicHash('#nope/x')).toEqual({ topic: null, row: null });
    expect(parseTopicHash('#%')).toEqual({ topic: null, row: null });
  });

  it('keeps links to the sections of the earlier Settings page working', () => {
    expect(['naming', 'matching', 'files', 'downloads', 'moving'].map((h) => parseTopicHash(`#${h}`).topic)).toEqual([
      'names',
      'asking',
      'asking',
      'connections',
      'moving',
    ]);
  });
});

describe('legacy redirects and links', () => {
  it('covers the retired pages', () => {
    expect(LEGACY_REDIRECTS).toEqual({
      jobs: '/',
      activity: '/history',
      watch: '/settings#folders',
      formats: '/settings#names',
      import: '/?import=1',
    });
  });

  it('builds item links', () => {
    expect(itemLink(6, 123)).toBe('/jobs/6?item=123');
    expect(itemLink(6, null)).toBe('/jobs/6');
  });
});
