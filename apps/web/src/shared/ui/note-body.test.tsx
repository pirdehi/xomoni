// @vitest-environment happy-dom
import { MessageBar } from '@fluentui/react-components';
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { NoteBody } from './note-body';

describe('NoteBody (#650, #651)', () => {
  it('is the bar’s body, with its text, and a style of its own beside Fluent’s', () => {
    render(
      <MessageBar intent="warning" layout="multiline">
        <NoteBody>Sending isn’t set up on xomoni.com yet.</NoteBody>
      </MessageBar>,
    );
    const body = screen.getByText('Sending isn’t set up on xomoni.com yet.');
    expect(body).toHaveClass('fui-MessageBarBody', 'xomoni-note-body');
    expect(body.closest('.fui-MessageBar')).not.toBeNull();
  });

  it('keeps a class passed to it', () => {
    render(
      <MessageBar layout="multiline">
        <NoteBody className="extra">Note</NoteBody>
      </MessageBar>,
    );
    expect(screen.getByText('Note')).toHaveClass('extra', 'xomoni-note-body');
  });
});
