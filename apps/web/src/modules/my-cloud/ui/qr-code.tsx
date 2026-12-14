'use client';
// A QR code drawn as React elements (#698): `uqr` encodes the text into a grid of dark and light modules, and the
// dark ones become one SVG path. No markup string is ever parsed (no innerHTML: the site enforces Trusted Types). Dark
// ink on white paper in both themes, with a quiet zone, so a phone's camera reads it on a dark page too.
import { makeStyles } from '@fluentui/react-components';
import { SKY_GROUND, SKY_TEXT } from '@xomoni/sky-material';
import { useMemo } from 'react';
import { encode } from 'uqr';

/** Modules of white around the code: the quiet zone scanners need (the QR standard asks for four). */
export const QR_QUIET_ZONE = 4;

const useStyles = makeStyles({
  // Square, as wide as it may be up to 256 px: on a 360 px phone it fits beside the card's padding.
  code: { display: 'block', width: '100%', maxWidth: '256px', height: 'auto', aspectRatio: '1' },
});

/**
 * The SVG path of a QR grid's dark modules, one unit per module, offset by `border`: each row's runs of dark modules
 * as rectangles. Pure, for the tests.
 */
export function qrPath(grid: readonly (readonly boolean[])[], border: number = QR_QUIET_ZONE): string {
  const parts: string[] = [];
  grid.forEach((row, y) => {
    let x = 0;
    while (x < row.length) {
      if (!row[x]) {
        x += 1;
        continue;
      }
      const start = x;
      while (x < row.length && row[x]) x += 1;
      parts.push(`M${String(start + border)} ${String(y + border)}h${String(x - start)}v1h-${String(x - start)}z`);
    }
  });
  return parts.join('');
}

/** `value` as a QR code (error correction M), named `label` for assistive technology. */
export function QrCode({ value, label }: { value: string; label: string }) {
  const s = useStyles();
  const { size, path } = useMemo(() => {
    const qr = encode(value, { ecc: 'M', border: 0 });
    return { size: qr.size + QR_QUIET_ZONE * 2, path: qrPath(qr.data) };
  }, [value]);
  return (
    <svg
      className={s.code}
      viewBox={`0 0 ${String(size)} ${String(size)}`}
      role="img"
      aria-label={label}
      shapeRendering="crispEdges"
      data-qr-modules={size - QR_QUIET_ZONE * 2}
    >
      <rect width={size} height={size} fill={SKY_GROUND.paper} />
      <path d={path} fill={SKY_TEXT.ink} />
    </svg>
  );
}
