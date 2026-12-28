import type { ReactNode } from 'react';
import { cn } from '@/lib/cn';

/** Frame of the main pages (Home, History, Settings): one calm column with room around it. */
export function Screen({ wide, className, children }: { wide?: boolean; className?: string; children: ReactNode }) {
  return (
    <div className="px-4 pb-14 pt-7 nav:px-[52px] nav:pb-[72px] nav:pt-11">
      <div className={cn('mx-auto flex w-full flex-col', wide ? 'max-w-[1080px]' : 'max-w-[1020px]', className)}>{children}</div>
    </div>
  );
}

/** Page title with the one sentence that says what the page is for. */
export function PageHead({ title, lead }: { title: ReactNode; lead: ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col gap-2">
      <h1 className="text-[31px] font-semibold leading-[1.12] nav:text-[40px]">{title}</h1>
      <p className="max-w-[72ch] text-lg leading-[1.5] text-mid [text-wrap:pretty]">{lead}</p>
    </div>
  );
}
