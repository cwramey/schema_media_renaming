import { useMemo } from 'react';
import { useFormatCatalog, useFormats } from '@/api/hooks';
import type { FormatOut } from '@/api/types';
import { EDIT_KINDS, defaultFormat, detectNaming, type EditKind, type NamingChoice } from './mapping';

/** Which naming preset each kind uses now. */
export function useNaming() {
  const formats = useFormats();
  const catalog = useFormatCatalog();
  const presets = useMemo(() => catalog.data?.presets ?? [], [catalog.data]);
  const choices = useMemo(() => {
    const used = Object.fromEntries(EDIT_KINDS.map((k) => [k, defaultFormat(formats.data, k)])) as Record<EditKind, FormatOut | undefined>;
    const choice = detectNaming({ movie: used.movie?.expression, series: used.series?.expression, anime: used.anime?.expression }, presets);
    return Object.fromEntries(EDIT_KINDS.map((k) => [k, { choice: choice[k], format: used[k] }])) as Record<
      EditKind,
      { choice: NamingChoice; format: FormatOut | undefined }
    >;
  }, [formats.data, presets]);
  return {
    choices,
    presets,
    isPending: formats.isPending || catalog.isPending,
    error: formats.error ?? catalog.error,
    refetch: () => {
      void formats.refetch();
      void catalog.refetch();
    },
  };
}
