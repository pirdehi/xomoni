'use client';
// Your whole map (#736): the archipelago, the antique sea chart the founder approved for a computer, opened in a window
// from the pocket atlas on any screen, as they asked on 2026-12-14, with a magnifier to look closely at any part. The
// chart is drawn settled at where the person is (nothing moves in it) and without its note, whose button the atlas
// already holds. Its still art comes from the server through `WithJourneyChartArt`, above this in the tree.
import {
  Button,
  Dialog,
  DialogActions,
  DialogBody,
  DialogContent,
  DialogSurface,
  DialogTitle,
  DialogTrigger,
  makeStyles,
} from '@fluentui/react-components';
import { ZoomIn20Regular } from '@fluentui/react-icons';
import type { JourneyMap } from '../domain/journey-map';
import { JourneyChart } from './journey-chart';
import { JourneyMagnifier } from './journey-magnifier';

const useStyles = makeStyles({
  open: { alignSelf: 'center', minHeight: '44px' },
  surface: { width: 'min(1240px, 96vw)', maxWidth: 'min(1240px, 96vw)' },
});

/** The button that opens the whole map, and the window it opens: the chart of `map` under a magnifier. */
export function JourneyWholeMap({ map }: { readonly map: JourneyMap }) {
  const s = useStyles();
  return (
    <Dialog>
      <DialogTrigger disableButtonEnhancement>
        <Button className={s.open} icon={<ZoomIn20Regular />} appearance="secondary">
          See the whole map
        </Button>
      </DialogTrigger>
      <DialogSurface className={s.surface}>
        <DialogBody>
          <DialogTitle>Your whole map</DialogTitle>
          <DialogContent>
            <JourneyMagnifier label="Your whole map, under a magnifier">
              <JourneyChart map={map} from={null} direction={null} mapOnly />
            </JourneyMagnifier>
          </DialogContent>
          <DialogActions>
            <DialogTrigger disableButtonEnhancement>
              <Button appearance="primary">Close</Button>
            </DialogTrigger>
          </DialogActions>
        </DialogBody>
      </DialogSurface>
    </Dialog>
  );
}
