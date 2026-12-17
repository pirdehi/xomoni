'use client';
// The header's drop-down menus in Sky material (#687, ADR-0064): *Services* and the account menu. Plain React rather
// than Fluent's `Menu`, so the panel is Sky's own matte paper with no theme to undo. It follows the WAI-ARIA menu
// button pattern: the button opens it on a click, Enter, Space or the arrows (never on hover alone), the arrows move
// through it, Escape closes it and gives focus back to the button, and a click elsewhere or Tab out of it closes it.
import Link from 'next/link';
import {
  type KeyboardEvent,
  type ReactNode,
  createContext,
  useCallback,
  useContext,
  useEffect,
  useId,
  useRef,
  useState,
} from 'react';
import css from './site-chrome.module.css';

/** Where focus goes as a menu opens: its first item (a click, Enter, Space, the down arrow) or its last (the up arrow). */
type FocusOnOpen = 'first' | 'last';

/** Closes the menu an item is in; an item calls it as it is chosen. */
const CloseMenu = createContext<() => void>(() => undefined);

/** The items of an open menu, in order, as the arrows move through them. */
function itemsOf(menu: HTMLElement | null): HTMLElement[] {
  return menu ? Array.from(menu.querySelectorAll<HTMLElement>('[role="menuitem"]')) : [];
}

/** What a {@link HeaderMenu} is made of. */
export interface HeaderMenuProps {
  /** The button's content: its words, an avatar, and the chevron the menu adds after them. */
  label: ReactNode;
  /** The button's accessible name, when its content alone doesn't say it (the account's avatar). */
  buttonName?: string;
  /** The button's look. */
  buttonClassName?: string;
  /** Marks the button as standing for the page the person is on (`aria-current="page"`): the sun dot. */
  current?: boolean;
  /** The menu's accessible name, such as "Services". */
  menuName: string;
  /** The panel's look: its width and which side it is lined up with. */
  panelClassName?: string;
  /** What comes before the menu's items in the panel and isn't one of them, such as who is signed in. */
  head?: ReactNode;
  /** The items: {@link MenuLink}s, {@link MenuAction}s and {@link MenuSeparator}s. */
  children: ReactNode;
  /** A `data-*` hook for the button, kept from the Fluent menu it replaces (`data-services-menu`). */
  buttonData?: Record<`data-${string}`, string>;
}

/**
 * A button that opens a menu of links in a paper panel below it. The panel is in the page only while open, so a
 * screen reader never meets a hidden menu, and `aria-controls` names it only then. Opening moves focus into it; the
 * open button carries the sun line and its chevron turns (`aria-expanded`, styled by the header's CSS).
 */
export function HeaderMenu({
  label,
  buttonName,
  buttonClassName,
  current = false,
  menuName,
  panelClassName,
  head,
  children,
  buttonData,
}: HeaderMenuProps) {
  const [open, setOpen] = useState(false);
  const focusOnOpen = useRef<FocusOnOpen>('first');
  const wrap = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const id = useId();
  const menuId = `${id}-menu`;

  const close = useCallback((returnFocus: boolean) => {
    setOpen(false);
    if (returnFocus) button.current?.focus();
  }, []);

  // Focus goes into the menu once it is in the page.
  useEffect(() => {
    if (!open) return;
    const items = itemsOf(menu.current);
    (focusOnOpen.current === 'last' ? items.at(-1) : items[0])?.focus({ preventScroll: true });
  }, [open]);

  // A press anywhere outside the button and its panel closes it, leaving focus where the press put it.
  useEffect(() => {
    if (!open) return;
    const outside = (event: PointerEvent) => {
      if (!wrap.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('pointerdown', outside);
    return () => document.removeEventListener('pointerdown', outside);
  }, [open]);

  const openAt = (at: FocusOnOpen) => {
    focusOnOpen.current = at;
    setOpen(true);
  };

  const onButtonKey = (event: KeyboardEvent<HTMLButtonElement>) => {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      openAt(event.key === 'ArrowDown' ? 'first' : 'last');
    } else if (event.key === 'Escape' && open) {
      event.preventDefault();
      close(true);
    }
  };

  const onMenuKey = (event: KeyboardEvent<HTMLDivElement>) => {
    const items = itemsOf(menu.current);
    const at = items.indexOf(document.activeElement as HTMLElement);
    const move = (to: number) => {
      event.preventDefault();
      items[(to + items.length) % items.length]?.focus();
    };
    if (event.key === 'ArrowDown') move(at + 1);
    else if (event.key === 'ArrowUp') move(at < 0 ? -1 : at - 1);
    else if (event.key === 'Home') move(0);
    else if (event.key === 'End') move(-1);
    else if (event.key === 'Escape') {
      event.preventDefault();
      close(true);
    } else if (event.key === 'Tab') setOpen(false);
  };

  return (
    <div ref={wrap} className={css.menuWrap}>
      <button
        ref={button}
        type="button"
        className={buttonClassName}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        aria-label={buttonName}
        aria-current={current ? 'page' : undefined}
        onClick={() => (open ? close(false) : openAt('first'))}
        onKeyDown={onButtonKey}
        {...buttonData}
      >
        {label}
        <span className={css.chevron} aria-hidden="true">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" focusable="false">
            <path d="M5 8.5l1.8-1.8L12 11.9l5.2-5.2L19 8.5l-7 7z" />
          </svg>
        </span>
      </button>
      {open && (
        <div className={`${css.panel} ${panelClassName ?? ''}`} data-menu-panel="">
          {head}
          <div ref={menu} id={menuId} role="menu" aria-label={menuName} className={css.menuList} onKeyDown={onMenuKey}>
            <CloseMenu.Provider value={() => setOpen(false)}>{children}</CloseMenu.Provider>
          </div>
        </div>
      )}
    </div>
  );
}

/**
 * One link of a {@link HeaderMenu}: a site page through next/link, chosen with a click or Enter; with `reload`, a plain
 * link loaded as a new page, for an address that redirects (home, the landing), which next/link must not prefetch.
 */
export function MenuLink({
  href,
  className,
  current = false,
  reload = false,
  style,
  children,
}: {
  href: string;
  className?: string;
  /** A plain link, loaded as a new page: for a route handler's redirect. */
  reload?: boolean;
  /** The page the person is on: `aria-current="page"` and the sun dot. */
  current?: boolean;
  /** Custom properties for the row, such as its hour's wash. */
  style?: Record<`--${string}`, string>;
  children: ReactNode;
}) {
  const close = useContext(CloseMenu);
  const props = {
    href,
    role: 'menuitem',
    tabIndex: -1,
    className,
    'aria-current': current ? ('page' as const) : undefined,
    style,
    onClick: close,
  };
  return reload ? <a {...props}>{children}</a> : <Link {...props}>{children}</Link>;
}

/** One action of a {@link HeaderMenu} that isn't a link, such as *Sign out*. The menu closes as it runs. */
export function MenuAction({
  onSelect,
  className,
  children,
}: {
  onSelect: () => void;
  className?: string;
  children: ReactNode;
}) {
  const close = useContext(CloseMenu);
  return (
    <button
      type="button"
      role="menuitem"
      tabIndex={-1}
      className={className}
      onClick={() => {
        close();
        onSelect();
      }}
    >
      {children}
    </button>
  );
}

/** A line between groups of a {@link HeaderMenu}'s items. */
export function MenuSeparator() {
  return <div role="separator" className={css.separator} />;
}
