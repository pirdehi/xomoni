// @vitest-environment happy-dom
import { render, screen, within } from '@testing-library/react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { SERVICE_STEPS, STEPS_GOAL } from '../domain/home';
import { HomeSteps, STEPS_INTRO, STEPS_TITLE } from './home-steps';
import css from './home-steps.module.css';
import { isBrandPath } from '@/modules/brand/domain/routes';

/** Whether a link leads into the brand book's pages, at the site's top level since #765 (`/cloud`, `/start`, …). */
const leadsToBrandPage = (href: string | null) => isBrandPath((href ?? '').split(/[?#]/)[0] ?? '');

const ON = true;
const OFF = false;

const region = () => screen.getByRole('region', { name: STEPS_TITLE });
const cards = () =>
  within(within(region()).getByRole('list', { name: 'How Xomoni works, step by step' })).getAllByRole('listitem');

/** The section as the server sends it, parsed back into a document. */
const markup = (brandBook: boolean) =>
  new DOMParser().parseFromString(renderToStaticMarkup(<HomeSteps brandBook={brandBook} />), 'text/html');

describe('HomeSteps, How it works in the hero’s sky (#577)', () => {
  it('is the section at #how, named by its heading, with #brand kept at its top', () => {
    render(<HomeSteps brandBook={ON} />);
    expect(region()).toHaveAttribute('id', 'how');
    expect(region().querySelector('#brand')).not.toBeNull();
    expect(within(region()).getByRole('heading', { level: 2 })).toHaveTextContent(STEPS_TITLE);
    expect(region()).toHaveTextContent(STEPS_INTRO);
    expect(region()).toHaveTextContent('How Xomoni works');
    expect(STEPS_TITLE).toBe('From who you are to what the world sees.');
  });

  it('with the brand book on: the book and the strategy available now, the rhythm next, the footprint on X today', () => {
    render(<HomeSteps brandBook={ON} />);
    const steps = cards();
    expect(steps).toHaveLength(SERVICE_STEPS.length + 1);
    expect(steps.map((step) => within(step).getByRole('heading', { level: 3 }).textContent)).toEqual([
      ...SERVICE_STEPS.map((step) => step.title),
      STEPS_GOAL.title,
    ]);
    expect(steps.map((step) => step.getAttribute('data-status'))).toEqual(['open', 'open', 'next', 'x-today', null]);
    SERVICE_STEPS.forEach((step, i) => {
      expect(steps[i]).toHaveTextContent(`Step ${String(i + 1)}`);
      expect(steps[i]).toHaveTextContent(step.body);
    });
    for (const step of steps.slice(0, 2)) expect(step).toHaveTextContent('Available now');
    expect(steps[2]).toHaveTextContent('Coming next');
    expect(steps[2]).toHaveTextContent('The brand coach is available now');
    expect(steps[3]).toHaveTextContent('Available on X today');
  });

  it('with the brand book off: nothing says available now; the book and the strategy open soon, the coach with them', () => {
    render(<HomeSteps brandBook={OFF} />);
    const steps = cards();
    expect(steps.map((step) => step.getAttribute('data-status'))).toEqual(['soon', 'soon', 'next', 'x-today', null]);
    for (const step of steps.slice(0, 2)) expect(step).toHaveTextContent('Opening soon');
    expect(steps[2]).toHaveTextContent('Coming next');
    expect(steps[2]).toHaveTextContent('The brand coach opens with your brand book.');
    expect(steps[3]).toHaveTextContent('Available on X today');
    expect(region()).not.toHaveTextContent(/available now/i);
  });

  it('ends with where the steps lead, with no status of its own', () => {
    render(<HomeSteps brandBook={ON} />);
    const goal = cards().at(-1)!;
    expect(goal).toHaveTextContent('Where it leads');
    expect(goal).toHaveTextContent(STEPS_GOAL.body);
    expect(goal).not.toHaveAttribute('data-status');
    expect(goal).not.toHaveTextContent(/Available|Opening soon|Coming next/);
  });

  it('marks each card’s chip and part with where it stands, for the glass’s look', () => {
    const doc = markup(ON);
    const chips = [...doc.querySelectorAll(`.${css.chip!}`)].map((chip) => chip.getAttribute('data-status'));
    expect(chips).toEqual(['open', 'open', 'next', 'x-today']);
    expect(doc.querySelector(`.${css.part!}`)).toHaveAttribute('data-status', 'open');
    expect(markup(OFF).querySelector(`.${css.part!}`)).toHaveAttribute('data-status', 'soon');
  });

  it('links each card’s title to its chapter below and the goal to the values, and offers nothing else', () => {
    render(<HomeSteps brandBook={ON} />);
    const links = within(region()).getAllByRole('link');
    expect(links.map((link) => [link.textContent, link.getAttribute('href')])).toEqual([
      ['Your brand book', '#brand-book'],
      ['Your plan', '#strategy'],
      ['Your publishing rhythm', '#rhythm'],
      ['Your digital footprint', '#footprint'],
      [STEPS_GOAL.title, '#values'],
    ]);
    cards().forEach((card, i) => expect(within(card).getByRole('link')).toBe(links[i]));
    // Only in-page links: no way in to the brand book or the extension from here, and no button.
    for (const link of links) expect(link.getAttribute('href')).toMatch(/^#[a-z-]+$/);
    expect(within(region()).queryAllByRole('button')).toHaveLength(0);
    expect(region().querySelectorAll('[tabindex], button, input')).toHaveLength(0);
    expect(region().querySelectorAll('a')).toHaveLength(5);
  });

  it('links nowhere new with the switch off: the same in-page links, none into the brand book', () => {
    render(<HomeSteps brandBook={OFF} />);
    for (const link of within(region()).getAllByRole('link')) {
      expect(link.getAttribute('href')).toMatch(/^#/);
      expect(leadsToBrandPage(link.getAttribute('href'))).toBe(false);
    }
  });

  it('hides its sky and the emblems from screen readers', () => {
    const doc = markup(ON);
    const sky = doc.querySelector(`.${css.sky!}`)!;
    expect(sky).toHaveAttribute('aria-hidden', 'true');
    expect(sky.querySelectorAll('[data-part^="cloud-"]')).toHaveLength(8);
    for (const emblem of doc.querySelectorAll(`.${css.medallion!}`))
      expect(emblem).toHaveAttribute('aria-hidden', 'true');
  });

  it('is static markup, the same every time, with no script and nothing from another host', () => {
    const html = renderToStaticMarkup(<HomeSteps brandBook={ON} />);
    expect(renderToStaticMarkup(<HomeSteps brandBook={ON} />)).toBe(html);
    expect(html).not.toMatch(/<script|on[a-z]+=|javascript:/i);
    expect(html).not.toMatch(/https?:\/\//);
  });

  it('defines every gradient and filter it uses under its own prefix, each id once, and moves no cloud', () => {
    const doc = markup(ON);
    const ids = [...doc.querySelectorAll('[id]')].map((element) => element.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids.filter((id) => !['how', 'brand', 'how-title'].includes(id))) expect(id).toMatch(/^steps-/);
    const used = [...doc.body.innerHTML.matchAll(/url\(#([\w-]+)\)/g)].map((m) => m[1]);
    expect(used.length).toBeGreaterThan(8);
    for (const id of used) expect(ids, `url(#${id!})`).toContain(id);
    // Still clouds: no drift class, and no drift in their style.
    for (const cloud of doc.querySelectorAll('[data-part^="cloud-"]')) {
      expect(cloud.getAttribute('style')).not.toContain('--dur');
      expect(cloud.getAttribute('class') ?? '').not.toMatch(/drift/);
    }
  });

  it('draws a different emblem for each step and for the goal', () => {
    const doc = markup(ON);
    const emblems = [...doc.querySelectorAll(`.${css.medallion!} svg`)].map((svg) => svg.innerHTML);
    // The four steps' and the goal's.
    expect(emblems).toHaveLength(5);
    expect(new Set(emblems).size).toBe(5);
  });
});
