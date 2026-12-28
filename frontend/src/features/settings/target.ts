import { createContext } from 'react';

/** The setting a link points at (`/settings#asking/sure`), so its row can come into view. */
export interface Target {
  key: string | null;
  /** Changes with every navigation, so following the same link twice works. */
  visit: string;
}

export const TargetContext = createContext<Target>({ key: null, visit: '' });
