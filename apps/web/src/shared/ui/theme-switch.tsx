'use client';
// The signed-in person's choice of theme, Light, Dark or System (#640, ADR-0065), as one radio group: under Appearance
// on the account page, the only place the choice is made. Signed out, the site is light, and a choice changes nothing.
// Fluent's RadioGroup gives the keyboard behaviour of a radio group: Tab reaches the chosen
// option, the arrow keys move and choose.
import { Radio, RadioGroup, makeStyles, mergeClasses, tokens } from '@fluentui/react-components';
import { useId } from 'react';
import { THEME_PREFERENCES, type ThemePreference, parseThemePreference } from '../config/theme';
import { setThemePreference, useThemePreference } from './theme';

/** Each choice as the switch names it. */
export const THEME_LABELS: Readonly<Record<ThemePreference, string>> = {
  light: 'Light',
  dark: 'Dark',
  system: 'System',
};

const useStyles = makeStyles({
  root: {
    display: 'flex',
    flexWrap: 'wrap',
    alignItems: 'center',
    columnGap: tokens.spacingHorizontalS,
  },
  label: { color: 'inherit' },
  group: { flexWrap: 'wrap' },
});

/**
 * The theme switch: a visible label and three radios, the signed-in person's stored choice checked (Light until they
 * choose). A choice applies at once, to this page and to every page after it in this browser while they are signed in.
 * `label` names the group; it is "Theme" unless a page says otherwise.
 */
export function ThemeSwitch({ label = 'Theme', className }: { label?: string; className?: string }) {
  const s = useStyles();
  const id = useId();
  const preference = useThemePreference();
  return (
    <div className={mergeClasses(s.root, className)}>
      <span id={id} className={s.label}>
        {label}
      </span>
      <RadioGroup
        layout="horizontal"
        aria-labelledby={id}
        value={preference}
        onChange={(_, data) => setThemePreference(parseThemePreference(data.value))}
        className={s.group}
        data-theme-switch=""
      >
        {THEME_PREFERENCES.map((choice) => (
          <Radio key={choice} value={choice} label={THEME_LABELS[choice]} />
        ))}
      </RadioGroup>
    </div>
  );
}
