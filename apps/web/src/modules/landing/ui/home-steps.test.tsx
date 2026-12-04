// @vitest-environment happy-dom
import { render, screen, within } from '@testing-library/react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { SERVICE_STEPS } from '../domain/home';
import { HomeSteps, STEPS_INTRO, STEPS_TITLE } from './home-steps';
import css from './home-steps.module.css';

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
    expect(region()).toHaveTextContent('How it works');
  });

  it('with the brand book on: the first three steps available now, Grow coming next, its coach available', () => {
    render(<HomeSteps brandBook={ON} />);
    const steps = cards();
    expect(steps.map((step) => within(step).getByRole('heading', { level: 3 }).textContent)).toEqual(
      SERVICE_STEPS.map((step) => step.title),
    );
    expect(steps.map((step) => step.getAttribute('data-status'))).toEqual(['open', 'open', 'open', 'next']);
    steps.forEach((step, i) => {
      expect(step).toHaveTextContent(`Step ${String(i + 1)}`);
      expect(step).toHaveTextContent(SERVICE_STEPS[i]!.body);
    });
    for (const step of steps.slice(0, 3)) expect(step).toHaveTextContent('Available now');
    expect(steps[3]).toHaveTextContent('Coming next');
    expect(steps[3]).toHaveTextContent('The brand coach is available now');
  });

  it('with the brand book off: nothing says available now; the steps open soon and the coach with the book', () => {
    render(<HomeSteps brandBook={OFF} />);
    const steps = cards();
    expect(steps.map((step) => step.getAttribute('data-status'))).toEqual(['soon', 'soon', 'soon', 'next']);
    for (const step of steps.slice(0, 3)) expect(step).toHaveTextContent('Opening soon');
    expect(steps[3]).toHaveTextContent('The brand coach opens with your brand book.');
    expect(region()).not.toHaveTextContent(/available now/i);
  });

  it('marks each card’s chip and part with where it stands, for the glass’s look', () => {
    const doc = markup(ON);
    const chips = [...doc.querySelectorAll(`.${css.chip!}`)].map((chip) => chip.getAttribute('data-status'));
    expect(chips).toEqual(['open', 'open', 'open', 'next']);
    expect(doc.querySelector(`.${css.part!}`)).toHaveAttribute('data-status', 'open');
    expect(markup(OFF).querySelector(`.${css.part!}`)).toHaveAttribute('data-status', 'soon');
  });

  it('has no link, button or focusable element: it says where each step stands and offers no way in', () => {
    render(<HomeSteps brandBook={ON} />);
    expect(within(region()).queryAllByRole('link')).toHaveLength(0);
    expect(within(region()).queryAllByRole('button')).toHaveLength(0);
    expect(region().querySelectorAll('[tabindex], a, button, input')).toHaveLength(0);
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

  it('draws a different emblem for each step', () => {
    const doc = markup(ON);
    const emblems = [...doc.querySelectorAll(`.${css.medallion!} svg`)].map((svg) => svg.innerHTML);
    expect(emblems).toHaveLength(4);
    expect(new Set(emblems).size).toBe(4);
  });
});
