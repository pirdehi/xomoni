'use client';
// Xomoni, the brand agent (#748, ADR-0072), as the founder asked on 2026-12-17: a round button with the site's logo at
// the bottom right of every signed-in brand page, on a computer and on a phone (above the phone's bar), which opens the
// agent's window. The window keeps the person's chats as ChatGPT and Claude do: the list of chats, newest first, *New
// chat*, any earlier chat opened again, and a chat deleted after asking. Each chat has its own memory, as the server
// gives the agent only that chat's messages. On a computer the window stands over the page's corner, the list beside
// the chat; on a phone it fills the screen, the list behind *Your chats*. Escape closes it, and the focus goes back to
// the button. `?xomoni=open` on the address opens it (the brand coach's old page sends there). It is always closed as
// a page opens, and closes when the person moves to another page (the founder's, 2026-12-17). The button wears a thin
// halo in the logo's four colours, turning for five seconds as the page opens and again while it is pointed at or
// focused, still for a person who asked for less motion: the site's rule for motion that lasts (WCAG 2.2.2).
import {
  Button,
  MessageBar,
  MessageBarBody,
  Spinner,
  makeStyles,
  mergeClasses,
  tokens,
} from '@fluentui/react-components';
import { ChatMultiple20Regular, Compose20Regular, Delete20Regular, Dismiss20Regular } from '@fluentui/react-icons';
import {
  type KeyboardEvent,
  type ReactNode,
  createContext,
  useCallback,
  useContext,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from 'react';
import { usePathname } from 'next/navigation';
import { ButtonLink } from '@/shared/ui/links';
import type { CoachEntry } from '../domain/coach';
import { type CoachChat, newestFirst } from '../domain/coach-chats';
import { BRAND_ROUTES } from '../domain/routes';
import {
  type CoachActionState,
  type XomoniOverviewState,
  deleteXomoniChat,
  xomoniChat,
  xomoniOverview,
} from '../server/actions';
import { callAction } from './action-call';
import { XomoniConversation } from './coach';
import {
  COACH_TITLE,
  XOMONI_CHATS,
  XOMONI_DELETE_ASK,
  XOMONI_NEW_CHAT,
  XOMONI_NO_CHATS,
  XOMONI_OPEN,
  XOMONI_START_FIRST,
} from './coach-content';

/** The site's mark, the agent's sign: the logo's four colours, from `public/brand-kit`. */
export const XOMONI_MARK_SRC = '/brand-kit/xomoni-mark-colour.svg';

/** The address's flag that opens the window as the page loads (`BRAND_ROUTES.xomoni`). */
export const XOMONI_OPEN_PARAM = 'xomoni';

/** A phone or a small tablet, where the window fills the screen and the button sits above the phone's bar. */
const NARROW = '@media (max-width: 1023.98px)';

/** A person who asked their system for less motion: the halo stands still. */
const NO_MOTION = '@media (prefers-reduced-motion: reduce)';

/** The logo's four colours (`xomoni-mark-colour.svg`), the halo's, in the order they turn. */
export const XOMONI_HALO_COLOURS = ['#f04438', '#fdb022', '#12b76a', '#2e90fa'] as const;

const HALO = `conic-gradient(from 0deg, ${[...XOMONI_HALO_COLOURS, XOMONI_HALO_COLOURS[0]].join(', ')})`;

/** One turn of the halo. Two turns as the page opens make its five seconds. */
const HALO_TURN = '2.5s';

const turning = { from: { transform: 'rotate(0deg)' }, to: { transform: 'rotate(360deg)' } };

/** A halo's turning: twice as the page opens, then still; the pointer or the focus turns it again. */
const haloMotion = {
  animationName: turning,
  animationDuration: HALO_TURN,
  animationTimingFunction: 'linear',
  animationIterationCount: 2,
  [NO_MOTION]: { animationName: 'none' },
};

const useStyles = makeStyles({
  launcher: {
    position: 'fixed',
    right: '24px',
    bottom: '24px',
    zIndex: 1000,
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    width: '60px',
    height: '60px',
    padding: 0,
    isolation: 'isolate',
    border: `${tokens.strokeWidthThin} solid ${tokens.colorNeutralStroke2}`,
    borderRadius: '50%',
    backgroundColor: tokens.colorNeutralBackground1,
    boxShadow: tokens.shadow16,
    cursor: 'pointer',
    // Around the button: a thin ring of the four colours, softly blurred into a glow.
    '::before': {
      content: '""',
      position: 'absolute',
      inset: '-4px',
      zIndex: -1,
      borderRadius: '50%',
      backgroundImage: HALO,
      maskImage: 'radial-gradient(farthest-side, transparent calc(100% - 3px), #000 calc(100% - 2px))',
      filter: 'blur(1.5px)',
      opacity: 0.85,
      pointerEvents: 'none',
      ...haloMotion,
    },
    // Inside it: the same colours, faint, behind the mark.
    '::after': {
      content: '""',
      position: 'absolute',
      inset: '7px',
      zIndex: 0,
      borderRadius: '50%',
      backgroundImage: HALO,
      filter: 'blur(7px)',
      opacity: 0.16,
      pointerEvents: 'none',
      ...haloMotion,
    },
    ':hover': { boxShadow: tokens.shadow28 },
    ':hover::before': { animationIterationCount: 'infinite' },
    ':hover::after': { animationIterationCount: 'infinite' },
    ':focus-visible::before': { animationIterationCount: 'infinite' },
    ':focus-visible::after': { animationIterationCount: 'infinite' },
    ':focus-visible': { outline: `${tokens.strokeWidthThick} solid ${tokens.colorStrokeFocus2}`, outlineOffset: '2px' },
    [NARROW]: { right: '16px', bottom: 'calc(84px + env(safe-area-inset-bottom))' },
  },
  // On a phone the open window covers the screen, its own close button in its header.
  launcherHidden: { [NARROW]: { display: 'none' } },
  // The site's mark, as a picture behind an empty element (as the logotype draws it), its four colours its own.
  mark: {
    position: 'relative',
    zIndex: 1,
    display: 'block',
    width: '32px',
    height: '32px',
    backgroundImage: `url(${XOMONI_MARK_SRC})`,
    backgroundRepeat: 'no-repeat',
    backgroundPosition: 'center',
    backgroundSize: 'contain',
  },
  window: {
    position: 'fixed',
    right: '24px',
    bottom: '100px',
    zIndex: 1000,
    display: 'flex',
    flexDirection: 'column',
    width: 'min(820px, calc(100vw - 48px))',
    height: 'min(680px, calc(100vh - 140px))',
    overflow: 'hidden',
    border: `${tokens.strokeWidthThin} solid ${tokens.colorNeutralStroke2}`,
    borderRadius: '28px',
    backgroundColor: tokens.colorNeutralBackground1,
    boxShadow: tokens.shadow28,
    [NARROW]: { inset: 0, width: 'auto', height: 'auto', borderRadius: 0, border: 'none' },
  },
  head: {
    display: 'flex',
    alignItems: 'center',
    gap: tokens.spacingHorizontalS,
    padding: `${tokens.spacingVerticalS} ${tokens.spacingHorizontalM}`,
    borderBottom: `${tokens.strokeWidthThin} solid ${tokens.colorNeutralStroke2}`,
  },
  headMark: {
    display: 'block',
    flexShrink: 0,
    width: '28px',
    height: '28px',
    backgroundImage: `url(${XOMONI_MARK_SRC})`,
    backgroundRepeat: 'no-repeat',
    backgroundPosition: 'center',
    backgroundSize: 'contain',
  },
  title: {
    margin: 0,
    flexGrow: 1,
    color: tokens.colorNeutralForeground1,
    fontSize: tokens.fontSizeBase400,
    fontWeight: tokens.fontWeightSemibold,
  },
  // The history's button shows only on a phone, where the list isn't beside the chat.
  chatsButton: { display: 'none', [NARROW]: { display: 'inline-flex' } },
  touch: { [NARROW]: { minHeight: '44px', minWidth: '44px' } },
  body: {
    display: 'grid',
    gridTemplateColumns: '248px minmax(0, 1fr)',
    flexGrow: 1,
    minHeight: 0,
    [NARROW]: { gridTemplateColumns: 'minmax(0, 1fr)' },
  },
  history: {
    display: 'flex',
    flexDirection: 'column',
    gap: tokens.spacingVerticalS,
    minHeight: 0,
    overflowY: 'auto',
    padding: tokens.spacingHorizontalM,
    borderRight: `${tokens.strokeWidthThin} solid ${tokens.colorNeutralStroke2}`,
    backgroundColor: tokens.colorNeutralBackground2,
    [NARROW]: { borderRight: 'none' },
  },
  // On a phone the list and the chat take turns: the one not shown is out of the page.
  narrowHidden: { [NARROW]: { display: 'none' } },
  historyTitle: {
    margin: 0,
    color: tokens.colorNeutralForeground3,
    fontSize: tokens.fontSizeBase200,
    fontWeight: tokens.fontWeightSemibold,
    textTransform: 'uppercase',
    letterSpacing: '0.04em',
  },
  list: { display: 'flex', flexDirection: 'column', gap: '2px', margin: 0, padding: 0, listStyleType: 'none' },
  item: { display: 'flex', alignItems: 'center', gap: '2px', minWidth: 0 },
  open: {
    flexGrow: 1,
    minWidth: 0,
    justifyContent: 'flex-start',
    textAlign: 'start',
    fontWeight: tokens.fontWeightRegular,
  },
  openLabel: { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' },
  current: { backgroundColor: tokens.colorNeutralBackground1Selected, fontWeight: tokens.fontWeightSemibold },
  confirm: {
    display: 'flex',
    flexDirection: 'column',
    gap: tokens.spacingVerticalXS,
    padding: tokens.spacingVerticalS,
    borderRadius: '4px',
    backgroundColor: tokens.colorNeutralBackground1,
  },
  confirmRow: { display: 'flex', gap: tokens.spacingHorizontalS },
  muted: { margin: 0, color: tokens.colorNeutralForeground3, fontSize: tokens.fontSizeBase200 },
  main: { display: 'flex', flexDirection: 'column', minHeight: 0, minWidth: 0 },
  centre: {
    display: 'flex',
    flexDirection: 'column',
    gap: tokens.spacingVerticalM,
    alignItems: 'flex-start',
    padding: tokens.spacingHorizontalL,
  },
});

/** The window's overview, as the action hands it back: consent, chats, questions left, the next step. */
type CoachOverview = NonNullable<XomoniOverviewState['overview']>;

/** One question answered, as the action hands it back. */
type CoachExchange = NonNullable<CoachActionState['exchange']>;

/** What the pages around the agent can do: open its window, as a link to the agent does. */
interface XomoniControls {
  /** Opens the window (on a new chat when it wasn't open yet). */
  readonly open: () => void;
}

const XomoniContext = createContext<XomoniControls | null>(null);

/**
 * The window's controls, for a button that opens the agent; null outside {@link XomoniAgent} (a page without it links
 * to `BRAND_ROUTES.xomoni` instead).
 */
export function useXomoni(): XomoniControls | null {
  return useContext(XomoniContext);
}

/**
 * A button that opens the agent's window where the agent is on the page, else a link to the journey with the window
 * open: for the places that said *Ask your brand coach* before (#748).
 */
export function AskXomoniButton({ children, className }: { children: ReactNode; className?: string }) {
  const controls = useXomoni();
  if (controls)
    return (
      <Button className={className} onClick={controls.open}>
        {children}
      </Button>
    );
  return (
    <ButtonLink href={BRAND_ROUTES.xomoni} className={className}>
      {children}
    </ButtonLink>
  );
}

/** What the window holds once its overview is read. */
interface Loaded {
  readonly overview: CoachOverview;
  readonly chats: readonly CoachChat[];
}

/** The chat shown: a new one (no chat yet), or one of the person's, with its messages once read. */
type Shown =
  | { readonly kind: 'new' }
  | { readonly kind: 'chat'; readonly chat: CoachChat; readonly entries: readonly CoachEntry[] | null };

/** The day a chat was last written to, short, in the person's own language. */
function dayOf(at: string): string {
  const date = new Date(at);
  return Number.isNaN(date.getTime()) ? '' : date.toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
}

/** The history: *New chat*, then each chat, newest first, to open or to delete after asking. */
function History({
  chats,
  current,
  onNew,
  onOpen,
  onDelete,
}: {
  chats: readonly CoachChat[];
  current: string | null;
  onNew: () => void;
  onOpen: (chat: CoachChat) => void;
  onDelete: (chat: CoachChat) => Promise<string | null>;
}) {
  const s = useStyles();
  const [asking, setAsking] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const titleId = useId();
  return (
    <>
      <Button appearance="primary" icon={<Compose20Regular />} onClick={onNew} className={s.touch}>
        {XOMONI_NEW_CHAT}
      </Button>
      <h3 id={titleId} className={s.historyTitle}>
        {XOMONI_CHATS}
      </h3>
      {error && (
        <MessageBar intent="error">
          <MessageBarBody>{error}</MessageBarBody>
        </MessageBar>
      )}
      {chats.length === 0 ? (
        <p className={s.muted}>{XOMONI_NO_CHATS}</p>
      ) : (
        <ul className={s.list} aria-labelledby={titleId}>
          {chats.map((chat) => (
            <li key={chat.id}>
              {asking === chat.id ? (
                <div className={s.confirm} role="group" aria-label={`Delete ${chat.title}`}>
                  <p className={s.muted}>{XOMONI_DELETE_ASK}</p>
                  <div className={s.confirmRow}>
                    <Button
                      size="small"
                      appearance="primary"
                      disabledFocusable={deleting}
                      onClick={() => {
                        setDeleting(true);
                        setError(null);
                        void onDelete(chat).then((problem) => {
                          setDeleting(false);
                          setAsking(null);
                          setError(problem);
                        });
                      }}
                    >
                      {deleting ? 'Deleting…' : 'Delete'}
                    </Button>
                    <Button size="small" onClick={() => setAsking(null)} disabled={deleting}>
                      Keep
                    </Button>
                  </div>
                </div>
              ) : (
                <div className={s.item}>
                  <Button
                    appearance="subtle"
                    className={mergeClasses(s.open, s.touch, chat.id === current && s.current)}
                    aria-current={chat.id === current ? 'true' : undefined}
                    title={chat.title}
                    onClick={() => onOpen(chat)}
                  >
                    <span className={s.openLabel} dir="auto">
                      {chat.title}
                    </span>
                  </Button>
                  <Button
                    appearance="subtle"
                    icon={<Delete20Regular />}
                    aria-label={`Delete chat: ${chat.title}`}
                    title={`Last message ${dayOf(chat.updatedAt)}`}
                    className={s.touch}
                    onClick={() => setAsking(chat.id)}
                  />
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

/**
 * The agent on the page: the round button, its window while open, and {@link useXomoni} for the pages under it. Mounted
 * by every brand page's layout, and by the dashboard while the brand book is on for the person (ADR-0072).
 */
export function XomoniAgent({ children }: { children?: ReactNode }) {
  const s = useStyles();
  // Closed as every page opens: a move to another page closes it (state adjusted while rendering, as React advises for
  // a change of a value it is given, so no frame shows it open on the new page).
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [page, setPage] = useState(pathname);
  if (page !== pathname) {
    setPage(pathname);
    setOpen(false);
  }
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [shown, setShown] = useState<Shown>({ kind: 'new' });
  // On a phone, the list and the chat take turns.
  const [listOnPhone, setListOnPhone] = useState(false);
  // The questions left today, kept across chats, and a new view each time the person opens or starts a chat (not when
  // a new chat gets its id from its first answer, which keeps the question box and what it read out).
  const [left, setLeft] = useState<number | null>(null);
  const [view, setView] = useState(0);
  const openedFromAddress = useRef(false);
  const launcher = useRef<HTMLButtonElement>(null);
  const windowRef = useRef<HTMLDivElement>(null);
  const windowId = useId();
  const titleId = useId();

  const load = useCallback(async () => {
    setLoadError(null);
    const result = await callAction(() => xomoniOverview());
    if ('overview' in result && result.overview) {
      setLoaded({ overview: result.overview, chats: result.overview.chats });
      setLeft(result.overview.questionsLeft);
    } else setLoadError(result.error ?? 'Xomoni couldn’t open. Try again in a moment.');
  }, []);

  const show = useCallback(() => {
    setOpen(true);
    if (!loaded) void load();
  }, [load, loaded]);

  const close = useCallback(() => {
    setOpen(false);
    launcher.current?.focus();
  }, []);

  // `?xomoni=open` opens the window once, as the page loads, then leaves the address as it was without it.
  useEffect(() => {
    if (openedFromAddress.current) return;
    openedFromAddress.current = true;
    const url = new URL(window.location.href);
    if (url.searchParams.get(XOMONI_OPEN_PARAM) !== 'open') return;
    url.searchParams.delete(XOMONI_OPEN_PARAM);
    window.history.replaceState(window.history.state, '', `${url.pathname}${url.search}${url.hash}`);
    // Opened once the page is drawn, never inside this effect's own render pass.
    const opening = window.setTimeout(show, 0);
    return () => window.clearTimeout(opening);
  }, [show]);

  const openChat = useCallback(async (chat: CoachChat) => {
    setView((n) => n + 1);
    setShown({ kind: 'chat', chat, entries: null });
    setListOnPhone(false);
    const result = await callAction(() => xomoniChat(chat.id));
    if ('view' in result && result.view) {
      const view = result.view;
      setShown((now) => (now.kind === 'chat' && now.chat.id === chat.id ? { ...now, entries: view.entries } : now));
    } else {
      setShown({ kind: 'new' });
      setLoadError(result.error ?? 'That chat couldn’t be opened.');
    }
  }, []);

  const newChat = useCallback(() => {
    setView((n) => n + 1);
    setShown({ kind: 'new' });
    setListOnPhone(false);
    setLoadError(null);
  }, []);

  const asked = useCallback((exchange: CoachExchange) => {
    setLeft(exchange.questionsLeft);
    setShown((now) => {
      const before = now.kind === 'chat' ? (now.entries ?? []) : [];
      return { kind: 'chat', chat: exchange.chat, entries: [...before, exchange.question, exchange.answer] };
    });
    setLoaded((now) =>
      now
        ? { ...now, chats: newestFirst([exchange.chat, ...now.chats.filter((one) => one.id !== exchange.chat.id)]) }
        : now,
    );
  }, []);

  const remove = useCallback(async (chat: CoachChat): Promise<string | null> => {
    const result = await callAction(() => deleteXomoniChat(chat.id));
    if (!('deleted' in result) || !result.deleted) return result.error ?? 'That chat couldn’t be deleted.';
    setLoaded((now) => (now ? { ...now, chats: now.chats.filter((one) => one.id !== chat.id) } : now));
    setShown((now) => (now.kind === 'chat' && now.chat.id === chat.id ? { kind: 'new' } : now));
    return null;
  }, []);

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Escape' && !event.defaultPrevented) {
      event.stopPropagation();
      close();
    }
  };

  const controls = useMemo<XomoniControls>(() => ({ open: show }), [show]);
  const current = shown.kind === 'chat' ? shown.chat.id : null;
  const overview = loaded?.overview;

  return (
    <XomoniContext.Provider value={controls}>
      {children}
      <button
        ref={launcher}
        type="button"
        className={mergeClasses(s.launcher, open && s.launcherHidden)}
        aria-label={XOMONI_OPEN}
        aria-expanded={open}
        aria-controls={open ? windowId : undefined}
        data-xomoni-launcher=""
        onClick={() => (open ? close() : show())}
      >
        {/* The site's mark; the button's name says what it does. */}
        <span className={s.mark} aria-hidden data-xomoni-mark="" />
      </button>
      {open && (
        <div
          ref={windowRef}
          id={windowId}
          className={s.window}
          role="dialog"
          aria-labelledby={titleId}
          data-xomoni-window=""
          onKeyDown={onKeyDown}
        >
          <div className={s.head}>
            <span className={s.headMark} aria-hidden data-xomoni-mark="" />
            <h2 id={titleId} className={s.title}>
              {COACH_TITLE}
            </h2>
            {overview?.consented && (
              <>
                <Button
                  appearance="subtle"
                  icon={<ChatMultiple20Regular />}
                  className={mergeClasses(s.chatsButton, s.touch)}
                  aria-pressed={listOnPhone}
                  onClick={() => setListOnPhone((now) => !now)}
                >
                  {XOMONI_CHATS}
                </Button>
                <Button
                  appearance="subtle"
                  icon={<Compose20Regular />}
                  aria-label={XOMONI_NEW_CHAT}
                  className={mergeClasses(s.chatsButton, s.touch)}
                  onClick={newChat}
                />
              </>
            )}
            <Button
              appearance="subtle"
              icon={<Dismiss20Regular />}
              aria-label="Close Xomoni"
              onClick={close}
              className={s.touch}
            />
          </div>

          {!loaded ? (
            <div className={s.centre}>
              {loadError ? (
                <>
                  <MessageBar intent="error">
                    <MessageBarBody>{loadError}</MessageBarBody>
                  </MessageBar>
                  <Button onClick={() => void load()}>Try again</Button>
                </>
              ) : (
                <Spinner size="small" labelPosition="after" label="Opening Xomoni…" />
              )}
            </div>
          ) : !loaded.overview.consented ? (
            <div className={s.centre}>
              <p className={s.muted}>{XOMONI_START_FIRST}</p>
              <ButtonLink href={BRAND_ROUTES.start} appearance="primary">
                Start your brand book
              </ButtonLink>
            </div>
          ) : (
            <div className={s.body}>
              <nav className={mergeClasses(s.history, !listOnPhone && s.narrowHidden)} aria-label={XOMONI_CHATS}>
                <History
                  chats={loaded.chats}
                  current={current}
                  onNew={newChat}
                  onOpen={(one) => void openChat(one)}
                  onDelete={remove}
                />
              </nav>
              <section
                className={mergeClasses(s.main, listOnPhone && s.narrowHidden)}
                aria-label={shown.kind === 'chat' ? shown.chat.title : XOMONI_NEW_CHAT}
              >
                {loadError && (
                  <MessageBar intent="error">
                    <MessageBarBody>{loadError}</MessageBarBody>
                  </MessageBar>
                )}
                {shown.kind === 'chat' && shown.entries === null ? (
                  <div className={s.centre}>
                    <Spinner size="small" labelPosition="after" label="Opening the chat…" />
                  </div>
                ) : (
                  <XomoniConversation
                    key={view}
                    chat={shown.kind === 'chat' ? shown.chat : null}
                    entries={shown.kind === 'chat' ? (shown.entries ?? []) : []}
                    questionsLeft={left}
                    nextStep={loaded.overview.nextStep}
                    testSet={loaded.overview.testSet}
                    onAsked={asked}
                    onSpent={() => setLeft(0)}
                  />
                )}
              </section>
            </div>
          )}
        </div>
      )}
    </XomoniContext.Provider>
  );
}
