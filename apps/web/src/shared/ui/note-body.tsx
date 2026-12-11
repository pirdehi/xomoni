'use client';
// The text of a Fluent message bar that always wraps (#650, #651). Fluent's bar sets `white-space: nowrap`, and its
// multiline layout sets it back, in two style sheets whose order can come out either way: a bar on one line widens its
// column past a phone's screen. Set on the body itself, the rule never meets the bar's own.
import { MessageBarBody, makeStyles, mergeClasses } from '@fluentui/react-components';
import type { ReactNode } from 'react';

const useStyles = makeStyles({ body: { whiteSpace: 'normal' } });

/**
 * A `MessageBarBody` whose text wraps whatever the bar's styles say. Use it in a bar with `layout="multiline"`: the
 * automatic layout would start on one line and wrap only once the page runs.
 */
export function NoteBody({ children, className }: { children: ReactNode; className?: string }) {
  const s = useStyles();
  return <MessageBarBody className={mergeClasses('xomoni-note-body', s.body, className)}>{children}</MessageBarBody>;
}
