# ADR-0072: Xomoni, the brand agent: a round button, a chat window, chats with their own memory

- Status: Accepted
- Date: 2026-12-17

## Context

The brand coach (#546) was a page, `/brand/coach`, listed in the sidebar under *Journey*. It held one long conversation per person, and every question went to the brand AI with that conversation's latest exchanges as its history.

On 2026-12-17 the founder asked for something else (#748):

- no *Brand coach* page as it was;
- an AI agent named **Xomoni**, whose sign is the site's logo, in a round button at the bottom right of the screen, on a computer and on a phone;
- a click opens a chat window to ask the agent questions;
- chats managed as ChatGPT and Claude manage them: the list of chats, *New chat*, and each chat with its own memory.

## Decision

1. **The agent is Xomoni.** The window's title and every answer's name are *Xomoni*. Its sign is the site's mark in its four colours, `public/brand-kit/xomoni-mark-colour.svg`. The brand AI behind it is the coach's, unchanged: the same gateway, guardrail, refusal, safe fallback, limits and daily budget ([ADR-0051](0051-a-trained-domain-only-brand-ai.md)).
2. **A round button and a window, on every signed-in brand page.**
   - `ui/xomoni.tsx` (`XomoniAgent`) is mounted by `app/brand/layout.tsx`, and by `app/dashboard/screen.tsx` while the brand book is on for the person.
   - The button is fixed at the bottom right, and on a phone it sits above the phone's bar.
   - On a computer, the window stands over the page's corner, with the chats beside the open one.
   - On a phone, it fills the screen and the list is behind *Your chats*.
   - Escape closes it and returns the focus to the button. It is closed as every page opens and closes on a move to another page (the founder, 2026-12-17).
   - The button wears a thin halo in the logo's four colours, with a faint glow inside. It turns for five seconds as a page opens, and again while the button is pointed at or focused. It stands still for less motion. A halo that never stopped would need a Pause control (WCAG 2.2.2).
   - `/brand?xomoni=open` opens it, and `/brand/coach` now redirects there, so old links still lead to the agent.
   - *Brand coach* leaves the menu; the links that pointed to the page open the window.
3. **Chats in the database** (`20261217120000_brand_coach_chats.sql`):
   - `brand_coach_conversations`, the person's chats: a title of 1 to 120 characters, and when created and last written to.
     - Row Level Security lets each person read, start, rename and delete only their own.
     - The column grants let a person write only the title.
   - Each message has a `conversation_id`. A message may go only into a chat of the person's own, checked by the insert policy. A chat's messages are deleted with it.
   - A trigger moves a chat to the top of the history when a message is added.
   - Earlier messages move into one *Earlier chat* per person. A message without a chat is still allowed, so the change is additive and backward compatible.
   - The person's export lists the chats (`coach_chats`) and each message's chat; deleting their brand data deletes the chats.
4. **Each chat has its own memory.** The agent's history is only the messages of the chat being asked in (`application/coach.ts`). A new chat has none.
   - A chat starts with its first question, titled after it (`domain/coach-chats.ts`, at most 60 characters, cut at a word).
   - The chat is created only once the agent has answered, so a failure leaves no empty chat behind.
5. **Four Server Actions:**
   - `xomoniOverview`: the consent, the chats, the questions left and the next step;
   - `xomoniChat`: one chat's messages;
   - `askXomoni`: a question, in a chat or as the first of a new one;
   - `deleteXomoniChat`: deletes a chat.

   Every chat id from the browser must be a UUID and one of the person's own; otherwise the answer is `not_found`. Before the consent, the window explains where to start instead of offering the question box.

## Consequences

- People keep separate threads, and an earlier chat no longer colours a new one.
- The migration must reach production before the website that reads it.
- The data the person owns grows by their chats, which their export and deletion now include.
- The super-admin's audited view still shows messages, without their chats.
- Renaming a chat is allowed by the database but not yet offered in the window. When it is, its update must be proven as ADR-0057 asks.
- The scenarios and browser tests follow the merge ([ADR-0068](0068-publish-first-test-after.md)).

## Alternatives considered

- **Keep the coach's page and add the button as a link to it.** The founder asked for a chat window over every page, not another page.
- **Chats only in the browser.** They would be lost on another device, and the agent's memory is on the server anyway.
- **One conversation with dividers.** Each chat having its own memory, and deleting one, would then need markers in the messages instead of a table.
