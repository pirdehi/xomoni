'use client';
// A palette's contrast check, said calmly (#566): a quiet line when the text and background neutrals read well, and
// when they don't, a note with the pair, its ratio, what WCAG AA asks and the nearest colour that would read, never
// hidden. The editor adds *Use …* to take the suggestion. A colour reaches a style only as #RRGGBB.
import {
  Button,
  MessageBar,
  MessageBarBody,
  MessageBarTitle,
  makeStyles,
  tokens,
  typographyStyles,
} from '@fluentui/react-components';
import { CheckmarkCircle16Regular } from '@fluentui/react-icons';
import { HEX_COLOUR } from '../domain/blocks';
import { type ContrastSuggestion, type PaletteCheck, contrastNote } from '../domain/contrast';

const useStyles = makeStyles({
  pass: {
    display: 'flex',
    alignItems: 'flex-start',
    gap: tokens.spacingHorizontalXS,
    margin: 0,
    color: tokens.colorNeutralForeground3,
    ...typographyStyles.caption1,
  },
  icon: { flexShrink: 0, marginTop: '1px', color: tokens.colorPaletteGreenForeground1 },
  body: { display: 'flex', flexDirection: 'column', gap: tokens.spacingVerticalXS, minWidth: 0 },
  line: { margin: 0, overflowWrap: 'anywhere' },
  fix: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: tokens.spacingHorizontalS, margin: 0 },
  chip: {
    flexShrink: 0,
    width: '16px',
    height: '16px',
    borderRadius: tokens.borderRadiusSmall,
    border: `${tokens.strokeWidthThin} solid ${tokens.colorNeutralStroke1}`,
  },
});

/**
 * The check of a palette, or nothing for one of fewer than two colours. `onUse`, in the editor, takes the suggestion
 * (`Use #5F646C`).
 */
export function PaletteCheckNote({
  check,
  onUse,
}: {
  check: PaletteCheck | null;
  onUse?: ((suggestion: ContrastSuggestion) => void) | undefined;
}) {
  const s = useStyles();
  if (!check) return null;
  const note = contrastNote(check);
  if (check.passes)
    return (
      <p className={s.pass} role="note">
        <CheckmarkCircle16Regular className={s.icon} aria-hidden />
        <span>{`${note.title}. ${note.text}`}</span>
      </p>
    );
  const fix = check.suggestion;
  return (
    <MessageBar intent="warning" layout="multiline" role="note" aria-label={note.title}>
      <MessageBarBody>
        <MessageBarTitle>{note.title}</MessageBarTitle>
        <span className={s.body}>
          <span className={s.line} dir="auto">
            {note.text}
          </span>
          {fix && note.suggestion && (
            <span className={s.fix}>
              <span
                className={s.chip}
                style={HEX_COLOUR.test(fix.hex) ? { backgroundColor: fix.hex } : undefined}
                aria-hidden
              />
              <span className={s.line} dir="auto">
                {note.suggestion}
              </span>
              {onUse && (
                <Button size="small" onClick={() => onUse(fix)}>
                  {`Use ${fix.hex}`}
                </Button>
              )}
            </span>
          )}
        </span>
      </MessageBarBody>
    </MessageBar>
  );
}
