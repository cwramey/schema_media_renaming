import { describe, expect, it } from 'vitest';
import { ErrorBoundary, pageErrorText } from './ErrorBoundary';

describe('pageErrorText', () => {
  it('explains a page whose code is gone after an update', () => {
    for (const message of [
      'Failed to fetch dynamically imported module: http://nas:8420/assets/SettingsPage-abc.js', // Chrome
      'error loading dynamically imported module: http://nas:8420/assets/SettingsPage-abc.js', // Firefox
      'Importing a module script failed.', // Safari
    ]) {
      expect(pageErrorText(new TypeError(message)).title).toBe('Schema was updated');
    }
  });

  it('shows the message of any other error', () => {
    expect(pageErrorText(new Error('x is undefined'))).toEqual({ title: 'This page ran into a problem', message: 'x is undefined' });
  });
});

it('catches errors that are null or undefined too', () => {
  expect(ErrorBoundary.getDerivedStateFromError(undefined).error).toBeInstanceOf(Error);
});
