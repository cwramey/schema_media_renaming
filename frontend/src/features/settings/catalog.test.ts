import { describe, expect, it } from 'vitest';
import { GROUPS, SETTINGS, findSettings, groupInfo, isFolded, isSettingKey, settingInfo, type SettingKey } from './catalog';

const keys = Object.keys(SETTINGS) as SettingKey[];
const found = (q: string, hidden?: Set<SettingKey>) => findSettings(q, hidden).map((f) => f.key);

describe('the settings catalogue', () => {
  it('names every setting once per group', () => {
    const names = keys.map((k) => `${settingInfo(k).group}/${settingInfo(k).label}`);
    expect(new Set(names).size).toBe(names.length);
  });

  it('says what is folded away, for every group that folds something', () => {
    for (const g of Object.keys(GROUPS) as (keyof typeof GROUPS)[]) {
      const folds = keys.some((k) => settingInfo(k).group === g && settingInfo(k).more);
      expect([g, !!groupInfo(g).more]).toEqual([g, folds]);
    }
  });

  it('knows which links have to open "More options"', () => {
    expect(isFolded('wait', 'arrive')).toBe(true);
    expect(isFolded('wait', 'leave')).toBe(false);
    expect(isFolded('watch', 'arrive')).toBe(false);
    expect(isFolded('nope', 'arrive')).toBe(false);
    expect(isSettingKey('toString')).toBe(false);
  });
});

describe('find a setting', () => {
  it('finds settings by everyday and technical words', () => {
    expect(found('trash')).toContain('replaced');
    expect(found('hardlink')).toContain('mode');
    expect(found('confidence')).toEqual(['sure']);
    expect(found('api key')).toEqual(expect.arrayContaining(['tmdb', 'apiKey']));
    expect(found('dark')).toEqual(['theme']);
  });

  it('puts matches in the name first and needs every word', () => {
    expect(found('subtitles')[0]).toBe('subtitles');
    expect(found('delete replaced')).toEqual(['replaced']);
    expect(found('zebra')).toEqual([]);
    expect(found('   ')).toEqual([]);
  });

  it('does not care which apostrophe is typed', () => {
    expect(found("film's folder")).toEqual(found('film’s folder'));
    expect(found("film's folder")).toContain('inPlace');
  });

  it('leaves out rows that are not on the page, and long lists', () => {
    expect(found('demo', new Set<SettingKey>(['demo']))).toEqual([]);
    expect(found('a').length).toBeLessThanOrEqual(8);
  });
});
