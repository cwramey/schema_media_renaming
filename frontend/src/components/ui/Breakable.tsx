import { Fragment } from 'react';

/** Text with a path in it: lines break after separators before they break inside a name. */
export function Breakable({ text }: { text: string }) {
  return text.split(/(?<=[\\/._])/).map((part, i) => (
    <Fragment key={i}>
      {i > 0 && <wbr />}
      {part}
    </Fragment>
  ));
}
