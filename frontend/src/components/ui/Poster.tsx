import { useState } from 'react';
import { Film, Tv } from 'lucide-react';
import type { MediaKind } from '@/api/types';
import { cn } from '@/lib/cn';

/** A title's poster, or an icon when there is none (or it can't be loaded). */
export function Poster({ url, kind, width, className }: { url: string | null; kind: MediaKind; width: number; className?: string }) {
  // Remember which URL failed, so a row reused for another title tries its poster again.
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const size = { width, height: width * 1.5 };
  if (url && url !== failedUrl) {
    return (
      <img
        src={url}
        alt=""
        {...size}
        style={size}
        loading="lazy"
        decoding="async"
        referrerPolicy="no-referrer"
        onError={() => setFailedUrl(url)}
        className={cn('shrink-0 rounded object-cover', className)}
      />
    );
  }
  const Icon = kind === 'movie' ? Film : Tv;
  return (
    <span style={size} className={cn('flex shrink-0 items-center justify-center rounded bg-ink-850 text-muted', className)}>
      <Icon className={width > 40 ? 'h-6 w-6' : 'h-4 w-4'} aria-hidden />
    </span>
  );
}
