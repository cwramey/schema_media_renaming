import { CircleHelp, Folder, History, House, Link2, PackageOpen, Scale, SlidersHorizontal, Tag, UserRound, type LucideIcon } from 'lucide-react';
import type { SettingsTopic } from '@/lib/routes';

export interface NavItem {
  to: string;
  label: string;
  icon: LucideIcon;
  /** Match the path exactly (Home). */
  end?: boolean;
}

/** The whole main navigation: everything else is reached from these pages. */
export const NAV: readonly NavItem[] = [
  { to: '/', label: 'Home', icon: House, end: true },
  { to: '/history', label: 'History', icon: History },
  { to: '/compare', label: 'Compare', icon: Scale },
  { to: '/settings', label: 'Settings', icon: SlidersHorizontal },
];

/** The Settings topics, in the order a file meets them. */
export const TOPICS: readonly { id: SettingsTopic; label: string; lead: string; icon: LucideIcon }[] = [
  { id: 'folders', label: 'Folders', icon: Folder, lead: 'Where new downloads arrive, and where finished files are kept.' },
  { id: 'names', label: 'Names', icon: Tag, lead: 'What your files and folders are called when Schema is done.' },
  { id: 'asking', label: 'When to ask you', icon: CircleHelp, lead: 'What Schema does by itself, and when it checks with you first.' },
  { id: 'moving', label: 'Moving and cleanup', icon: PackageOpen, lead: 'How files get into your library, and what gets tidied up after.' },
  { id: 'connections', label: 'Connections', icon: Link2, lead: 'The other apps and websites Schema talks to.' },
  { id: 'account', label: 'Account and app', icon: UserRound, lead: 'Your sign-in, how Schema looks, and backups.' },
];
