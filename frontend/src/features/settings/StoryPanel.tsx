import { useEffect, useMemo, useRef, useState } from 'react';
import { useSettings, useValidateFormat, useWatchFolders } from '@/api/hooks';
import { Breakable } from '@/components/ui';
import { cn } from '@/lib/cn';
import type { SettingsTopic } from '@/lib/routes';
import { PREVIEW_SAMPLES } from './mapping';
import { changedSteps, storyOf, type StoryStep } from './story';
import { useNaming } from './useNaming';

/** Beside the settings: what they add up to for the next film, step by step. */
export function StoryPanel({ topic, className }: { topic: SettingsTopic; className?: string }) {
  const settings = useSettings().data;
  const folders = useWatchFolders().data;
  const { choices, isPending } = useNaming();
  const film = choices.movie;
  const steps = useMemo(
    () => (settings && folders && !isPending ? storyOf(settings, folders, film.choice) : null),
    [settings, folders, isPending, film.choice],
  );
  const fresh = useFresh(steps, topic);

  const expression = film.format?.expression;
  const preview = useValidateFormat(expression ? { expression, kind: 'movie', samples: [PREVIEW_SAMPLES.movie] } : null);
  const name = preview.data?.samples[0]?.output;

  if (!steps) return null;
  return (
    <aside
      aria-labelledby="story"
      className={cn('flex min-w-0 flex-col gap-[18px] rounded-2xl border border-ink-800 bg-side px-[22px] pb-4 pt-6', className)}
    >
      <div>
        <h2 id="story" className="text-xl font-semibold">
          What happens to a new film
        </h2>
        <p className="text-[15px] text-mid">Written from your settings. It changes as you change them.</p>
      </div>
      <ol className="flex flex-col">
        {steps.map((s, i) => {
          const here = s.topics.includes(topic);
          const changed = fresh.includes(s.id);
          return (
            <li key={s.id} className={cn('relative flex gap-3.5 rounded-[10px] pb-3 pl-2 pr-2.5 pt-2 transition-colors', changed && 'bg-tint-accent')}>
              {i < steps.length - 1 && <span aria-hidden className="absolute -bottom-3 left-[15px] top-[26px] w-0.5 bg-ink-800" />}
              <span
                aria-hidden
                className={cn('relative mt-1 h-4 w-4 shrink-0 rounded-full border-2', here ? 'border-accent bg-accent' : 'border-muted bg-side')}
              />
              <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                <strong className="font-semibold leading-[1.35] [overflow-wrap:anywhere]">
                  <Breakable text={s.title} />
                </strong>
                <span className="text-[15px] text-mid">{s.text}</span>
                {s.named && name && (
                  <span className="font-mono text-[13px] leading-[1.55] [overflow-wrap:anywhere]">
                    <Breakable text={name} />
                  </span>
                )}
                {changed && <span className="text-sm font-medium text-accent">Just changed</span>}
              </span>
            </li>
          );
        })}
      </ol>
    </aside>
  );
}

/** The steps the last change rewrote; forgotten when another topic opens. */
function useFresh(steps: StoryStep[] | null, topic: SettingsTopic): StoryStep['id'][] {
  const before = useRef(steps);
  const [fresh, setFresh] = useState<StoryStep['id'][]>([]);
  useEffect(() => setFresh([]), [topic]);
  useEffect(() => {
    const was = before.current;
    before.current = steps;
    if (!was || !steps) return;
    const changed = changedSteps(was, steps);
    if (changed.length > 0) setFresh(changed);
  }, [steps]);
  return fresh;
}
