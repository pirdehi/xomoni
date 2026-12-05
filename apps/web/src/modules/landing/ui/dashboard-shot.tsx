// The extension's dashboard as a picture (#239, #243), for the footprint chapter's *How it works on X*: light or dark to
// match the visitor's system, and the narrow one on a phone, where the whole page shrunk to a phone's width can't be
// read. Plain markup from `getImageProps`, so a server component can render it.
import { getImageProps } from 'next/image';

/**
 * Today's Home in the extension, taken from `npm run preview:ui` at 1440 × 1000, light and dark; on a phone, the same
 * Home in a 700 × 900 window, its main column's top 460 × 580 at twice the pixels. The words fit both.
 */
export const SHOT_ALT =
  'Xomoni’s Home for an X account: a paused job to resume, and what is still on the account and what Xomoni removed.';

/** Up to this width, the screenshot is the narrow one, which reads on a phone. */
const NARROW_SHOT = '(max-width: 639px)';

/**
 * The dashboard's screenshot in a <picture>, so the browser fetches only the one it shows, lazily, below the fold. Each
 * <source> has its own size, so the page keeps the right space for whichever is shown.
 */
export function DashboardShot({ className }: { className?: string }) {
  const common = { alt: SHOT_ALT, width: 1440, height: 1000, sizes: '(min-width: 1152px) 1104px, 100vw' };
  const narrow = { alt: SHOT_ALT, width: 920, height: 1160, sizes: '100vw' };
  const narrowDark = getImageProps({ ...narrow, src: '/screens/overview-narrow-dark.png' }).props.srcSet;
  const narrowLight = getImageProps({ ...narrow, src: '/screens/overview-narrow.png' }).props.srcSet;
  const dark = getImageProps({ ...common, src: '/screens/overview-dark.png' }).props.srcSet;
  const { props: light } = getImageProps({ ...common, src: '/screens/overview.png', loading: 'lazy' });
  return (
    <picture>
      <source
        media={`${NARROW_SHOT} and (prefers-color-scheme: dark)`}
        srcSet={narrowDark}
        width={narrow.width}
        height={narrow.height}
      />
      <source media={NARROW_SHOT} srcSet={narrowLight} width={narrow.width} height={narrow.height} />
      <source media="(prefers-color-scheme: dark)" srcSet={dark} />
      <img {...light} alt={SHOT_ALT} className={className} />
    </picture>
  );
}
