import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Folder, History, PackageOpen, Search } from 'lucide-react';
import { useSettings, useWatchFolders } from '@/api/hooks';
import type { HomeOut, RenameMode } from '@/api/types';
import { durationWords, listWords } from '@/lib/format';
import { topicLink } from '@/lib/routes';
import { ButtonLink } from '@/components/ui';

const LAST_STEP: Record<RenameMode, string> = {
  move: 'It renames and moves the file',
  copy: 'It puts a renamed copy in your library',
  hardlink: 'It shows the renamed file in both places',
  keeplink: 'It moves the file and leaves a link',
  symlink: 'It puts a renamed link in your library',
  test: 'It only shows what would happen',
};

/** Shown while nothing is going on: what Schema will do with the next download, from the real settings. */
export function NextDownload({ status, actions }: { status: HomeOut['status']; actions?: ReactNode }) {
  const settings = useSettings();
  const watch = useWatchFolders();
  const folder = watch.data?.find((w) => w.enabled);
  const wait = durationWords((folder?.settle_seconds ?? 30) * 1000);
  const auto = folder?.auto_execute ?? true;
  const mode = folder?.mode ?? settings.data?.default_mode ?? 'move';
  const sure = settings.data ? `less than ${Math.round(settings.data.min_confidence * 100)}% sure` : 'not sure';
  const servers = listWords(status.media_servers.filter((m) => m.enabled).map((m) => m.name));

  const steps = [
    { icon: Folder, title: 'You download something', text: 'Schema watches your downloads folder and notices it by itself.' },
    {
      icon: History,
      title: 'It waits until the file is complete',
      text: `The file must stay unchanged for ${wait}, so nothing half finished gets moved.`,
    },
    {
      icon: Search,
      title: 'It works out what the file is',
      text: auto ? `Schema looks the title up online. If it is ${sure}, it asks you on this page.` : 'Schema looks the title up online, then asks you on this page before anything moves.',
    },
    {
      icon: PackageOpen,
      title: LAST_STEP[mode],
      text:
        mode === 'test'
          ? 'This is a test run, so nothing on your disk changes.'
          : `Films, TV and anime each go to their own folder${servers ? `, and ${servers} shows them within seconds` : ''}.`,
    },
  ];

  return (
    <section aria-labelledby="next-download" className="flex flex-col gap-6 rounded-2xl bg-ink-900 p-5 sm:p-7">
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-1.5">
        <h2 id="next-download" className="text-2xl font-semibold">
          What happens to your next download
        </h2>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
          {folder && actions}
          <Link to="/settings" className="text-accent underline-offset-2 hover:underline">
            Change how this works
          </Link>
        </div>
      </div>
      {watch.data && !folder && (
        <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 rounded-xl bg-ink-950 px-5 py-4">
          <p className="min-w-0 flex-[1_1_300px]">
            {watch.data.length === 0
              ? 'Nothing yet, because Schema doesn’t know where your downloads land. Choose that folder, and this is what happens:'
              : 'Nothing right now. Watching is turned off, so new downloads stay where they are. Turn it on, and this is what happens:'}
          </p>
          <ButtonLink variant="primary" size="xl" to={topicLink('folders', watch.data.length === 0 ? 'downloads' : 'watch')}>
            {watch.data.length === 0 ? 'Choose the folder' : 'Turn it on'}
          </ButtonLink>
        </div>
      )}
      <ol className="grid gap-6 sm:grid-cols-2 xl:grid-cols-4">
        {steps.map(({ icon: Icon, title, text }, i) => (
          <li key={title} className="flex flex-col gap-2.5">
            <div className="flex items-center">
              <span className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-tint-accent text-accent" aria-hidden>
                <Icon className="h-[22px] w-[22px]" />
              </span>
              {i < steps.length - 1 && <span aria-hidden className="-mr-3.5 ml-2.5 hidden h-0.5 flex-1 bg-ink-800 xl:block" />}
            </div>
            <strong className="text-[17px] font-semibold leading-[1.3]">{title}</strong>
            <span className="text-[15px] text-mid">{text}</span>
          </li>
        ))}
      </ol>
    </section>
  );
}
