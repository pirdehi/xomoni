// @vitest-environment happy-dom
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { HeaderMenu, MenuAction, MenuLink, MenuSeparator } from './header-menu';

function Menu({ onSelect = () => undefined, current = false }: { onSelect?: () => void; current?: boolean }) {
  return (
    <>
      <HeaderMenu
        label="Things"
        menuName="Things"
        current={current}
        head={<p>Who is here</p>}
        buttonData={{ 'data-things': '' }}
      >
        <MenuLink href="/one">One</MenuLink>
        <MenuLink href="/two" current>
          Two
        </MenuLink>
        <MenuSeparator />
        <MenuAction onSelect={onSelect}>Three</MenuAction>
      </HeaderMenu>
      <button type="button">Elsewhere</button>
    </>
  );
}

const button = () => screen.getByRole('button', { name: 'Things' });
const item = (name: string) => screen.getByRole('menuitem', { name });

describe('HeaderMenu (#687)', () => {
  it('is closed at first, with no menu in the page and no controls named', () => {
    render(<Menu />);
    expect(button()).toHaveAttribute('aria-haspopup', 'menu');
    expect(button()).toHaveAttribute('aria-expanded', 'false');
    expect(button()).not.toHaveAttribute('aria-controls');
    expect(button()).toHaveAttribute('data-things', '');
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
    expect(screen.queryByText('Who is here')).not.toBeInTheDocument();
  });

  it('opens on a click with focus on its first item, names what it controls, and closes on a second click', async () => {
    render(<Menu />);
    await userEvent.click(button());

    const menu = screen.getByRole('menu', { name: 'Things' });
    expect(button()).toHaveAttribute('aria-expanded', 'true');
    expect(button()).toHaveAttribute('aria-controls', menu.id);
    expect(item('One')).toHaveFocus();
    // Items are reached with the arrows, not Tab.
    expect(item('One')).toHaveAttribute('tabindex', '-1');
    expect(
      within(menu)
        .getAllByRole('menuitem')
        .map((el) => el.textContent),
    ).toEqual(['One', 'Two', 'Three']);
    expect(within(menu).getByRole('separator')).toBeInTheDocument();
    // What comes before the items is in the panel, outside the menu itself.
    expect(within(menu).queryByText('Who is here')).not.toBeInTheDocument();
    expect(screen.getByText('Who is here')).toBeInTheDocument();
    expect(item('Two')).toHaveAttribute('aria-current', 'page');
    expect(item('One')).not.toHaveAttribute('aria-current');

    await userEvent.click(button());
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
  });

  it('opens with Enter, Space and the down arrow on its first item, and with the up arrow on its last', async () => {
    render(<Menu />);
    button().focus();
    for (const key of ['{Enter}', ' ', '{ArrowDown}']) {
      await userEvent.keyboard(key);
      expect(item('One')).toHaveFocus();
      await userEvent.keyboard('{Escape}');
      expect(button()).toHaveFocus();
    }
    await userEvent.keyboard('{ArrowUp}');
    expect(item('Three')).toHaveFocus();
  });

  it('moves with the arrows, round from the last to the first, and with Home and End', async () => {
    render(<Menu />);
    button().focus();
    await userEvent.keyboard('{ArrowDown}');
    await userEvent.keyboard('{ArrowDown}');
    expect(item('Two')).toHaveFocus();
    await userEvent.keyboard('{ArrowDown}{ArrowDown}');
    expect(item('One')).toHaveFocus();
    await userEvent.keyboard('{ArrowUp}');
    expect(item('Three')).toHaveFocus();
    await userEvent.keyboard('{Home}');
    expect(item('One')).toHaveFocus();
    await userEvent.keyboard('{End}');
    expect(item('Three')).toHaveFocus();
    // A key it doesn't use changes nothing.
    await userEvent.keyboard('x');
    expect(item('Three')).toHaveFocus();
  });

  it('closes with Escape, giving focus back to the button, also from the button itself', async () => {
    render(<Menu />);
    await userEvent.click(button());
    await userEvent.keyboard('{Escape}');
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
    expect(button()).toHaveFocus();

    await userEvent.click(button());
    button().focus();
    await userEvent.keyboard('{Escape}');
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
    expect(button()).toHaveFocus();
    // Escape on a closed menu does nothing more.
    await userEvent.keyboard('{Escape}');
    expect(button()).toHaveAttribute('aria-expanded', 'false');
  });

  it('closes on a press outside it, and on Tab out of it', async () => {
    render(<Menu />);
    await userEvent.click(button());
    // A press inside it keeps it open.
    await userEvent.click(screen.getByText('Who is here'));
    expect(screen.getByRole('menu')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Elsewhere' }));
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();

    await userEvent.click(button());
    await userEvent.tab();
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
  });

  it('closes as an item is chosen, and runs an action’s work', async () => {
    const onSelect = vi.fn();
    render(<Menu onSelect={onSelect} />);
    await userEvent.click(button());
    await userEvent.click(item('Three'));
    expect(onSelect).toHaveBeenCalledOnce();
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();

    await userEvent.click(button());
    await userEvent.click(item('One'));
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
  });

  it('marks its button as the page the person is on only when asked', () => {
    const { unmount } = render(<Menu current />);
    expect(button()).toHaveAttribute('aria-current', 'page');
    unmount();
    render(<Menu />);
    expect(button()).not.toHaveAttribute('aria-current');
  });

  it('gives an avatar button the name it is given', () => {
    render(
      <HeaderMenu
        label={<span aria-hidden="true">S</span>}
        buttonName="Account menu for sam@example.com, S"
        menuName="Your account"
      >
        <MenuLink href="/account">Settings</MenuLink>
      </HeaderMenu>,
    );
    expect(screen.getByRole('button', { name: 'Account menu for sam@example.com, S' })).toBeInTheDocument();
  });
});
