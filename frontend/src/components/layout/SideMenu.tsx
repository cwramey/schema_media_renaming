import { Link, NavLink, useLocation } from 'react-router-dom';
import { Check, CircleAlert, Minus, Plus } from 'lucide-react';
import { useHome } from '@/api/hooks';
import { cn } from '@/lib/cn';
import { formatNumber } from '@/lib/format';
import { parseTopicHash, topicLink } from '@/lib/routes';
import { Breakable, Button } from '@/components/ui';
import { Mark, Wordtype } from '@/components/brand/Mark';
import { openQuestions, serviceLines, serviceTitle, type ServiceLine } from '@/features/home/status';
import { NAV, TOPICS } from './nav';

// Phones have no room for four labels with an icon in front: there the icon sits on top.
const rowClass =
  'relative flex min-h-[46px] flex-1 flex-col items-center justify-center gap-0.5 rounded-[10px] px-1 py-1.5 text-sm font-medium transition-colors min-[520px]:flex-none min-[520px]:flex-row min-[520px]:gap-[7px] min-[520px]:px-2.5 min-[520px]:py-2 min-[520px]:text-base nav:gap-3 nav:px-3';
const rowTone = (on: boolean) => (on ? 'bg-ink-850 text-ice-100' : 'text-mid hover:bg-ink-900 hover:text-ice-100');

/** The menu beside every page; on narrow screens it is the header above it. */
export function SideMenu({ onAddFiles }: { onAddFiles: () => void }) {
  const home = useHome();
  const { pathname } = useLocation();
  const onSettings = pathname === '/settings';
  const waiting = home.data ? openQuestions(home.data) : 0;

  return (
    <header className="flex shrink-0 flex-col gap-3 border-b border-ink-800 bg-side px-4 py-3.5 nav:w-[264px] nav:gap-5 nav:overflow-y-auto nav:border-b-0 nav:border-r nav:border-r-ink-800/60 nav:py-6">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3 nav:gap-y-4">
        <Link to="/" aria-label="Schema home" className="flex items-center gap-3 rounded-lg px-2 py-1">
          <Mark size={40} />
          <Wordtype height={22} />
        </Link>
        <Button size="xl" className="nav:w-full" leftIcon={<Plus className="h-[18px] w-[18px]" aria-hidden />} onClick={onAddFiles}>
          Add files
        </Button>
      </div>

      <nav aria-label="Main" className="flex gap-1 nav:flex-col">
        {NAV.map(({ to, label, icon: Icon, end }) => (
          <NavLink
            key={to}
            to={to}
            end={end}
            className={({ isActive }) =>
              // Beside the open Settings topics, the topic is the highlighted row.
              cn(rowClass, rowTone(isActive), isActive && onSettings && 'nav:bg-transparent')
            }
          >
            <Icon className="h-5 w-5 shrink-0" aria-hidden />
            <span className="min-w-0 min-[520px]:flex-1">{label}</span>
            {to === '/' && waiting > 0 && (
              <span className="tabular absolute left-1/2 top-0.5 ml-2 min-w-[22px] rounded-full bg-[#FFBE73] px-1.5 text-center text-sm font-semibold text-[#2A1A00] min-[520px]:static min-[520px]:ml-0 min-[520px]:min-w-[26px] min-[520px]:px-2 min-[520px]:py-px">
                {waiting > 999 ? '999+' : formatNumber(waiting)}
                <span className="sr-only"> waiting for your answer</span>
              </span>
            )}
          </NavLink>
        ))}
      </nav>

      {onSettings && <TopicNav className="-mt-3 hidden flex-col gap-0.5 nav:flex" />}
      {home.data && <ServiceBox lines={serviceLines(home.data.status)} />}
    </header>
  );
}

/** The Settings topics: under "Settings" in the menu, or at the top of the page on narrow screens. */
export function TopicNav({ className }: { className?: string }) {
  const { hash } = useLocation();
  const current = parseTopicHash(hash).topic ?? 'folders';
  return (
    <nav aria-label="Settings topics" className={className}>
      {TOPICS.map(({ id, label, icon: Icon }) => (
        <Link
          key={id}
          to={topicLink(id)}
          aria-current={id === current ? 'page' : undefined}
          className={cn(
            'flex min-h-11 items-center gap-2 rounded-[10px] px-3 py-2 text-[15px] font-medium transition-colors nav:gap-3 nav:pl-4',
            rowTone(id === current),
          )}
        >
          <Icon className="h-[18px] w-[18px] shrink-0" aria-hidden />
          {label}
        </Link>
      ))}
    </nav>
  );
}

const LINE_ICON = { ok: Check, off: Minus, problem: CircleAlert } as const;
const LINE_TONE = { ok: 'text-success', off: 'text-muted', problem: 'text-warning' } as const;

/** "Is it working?" in one glance. A line that needs a look links to its settings. */
function ServiceBox({ lines }: { lines: ServiceLine[] }) {
  return (
    <div className="hidden flex-col gap-2.5 border-t border-ink-800 px-3 pb-1 pt-5 text-sm text-mid nav:flex">
      <strong className="font-semibold text-ice-100">{serviceTitle(lines)}</strong>
      {lines.map((l) => {
        const Icon = LINE_ICON[l.state];
        return (
          <span key={l.key} className="flex items-start gap-2.5">
            <Icon className={cn('mt-0.5 h-4 w-4 shrink-0', LINE_TONE[l.state])} aria-hidden />
            {l.state === 'problem' ? (
              <Link to={topicLink(l.topic)} className="min-w-0 underline underline-offset-2 [overflow-wrap:anywhere] hover:text-ice-100">
                <Breakable text={l.text} />
              </Link>
            ) : (
              <span className="min-w-0 [overflow-wrap:anywhere]">
                <Breakable text={l.text} />
              </span>
            )}
          </span>
        );
      })}
    </div>
  );
}
