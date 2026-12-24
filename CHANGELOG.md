# Changelog

Notable changes to the Xomoni extension and xomoni.com. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and versions follow [Semantic Versioning](https://semver.org/). A release ships the extension as a zip on [GitHub Releases](https://github.com/pirdehi/xomoni/releases); see [docs/RELEASING.md](docs/RELEASING.md).

## [Unreleased]

### Added

- **Your brand book opens as an empty book, behind the switch** (#760). *Brand Book* in the menu always opens its page now. Before, it sent you back to the step you were on without a word, so the click seemed to do nothing. Until your analyses are done, the page shows your book as an empty book. First come the steps that fill it: Goal and consent, Discovery, Interview, Analysis, then Write your book. Each says whether it is done, the one to do now (with its button), or waiting, and Discovery counts the five tests you finished. Then the open book: a blank cover, and the contents with the twenty sections in order, each *Ready* or marked with the step it needs, and how many of the twenty are ready. Last, the **Premium edition**, locked: more chapters from the advanced level of your tests and an action plan, its chapters not shown until you unlock it. Its button says *Coming soon* and leads to the plans. The Premium edition also sits under your book while it is made and once you read it.
- **Xomoni, your brand agent, behind the switch** (#748, ADR-0072). The brand coach's page is gone, and so is *Brand coach* in the menu. Instead, a round button with Xomoni's logo sits at the bottom right of every page of your brand, on a computer and on a phone, and opens a chat with Xomoni. Your chats are kept as in ChatGPT or Claude: *New chat* starts one, the list shows your earlier chats newest first, and any of them opens again, or can be deleted once you say so. Each chat has its own memory: Xomoni reads only that chat's messages, so a new chat starts fresh. Your earlier conversation with the coach is kept as one chat, *Earlier chat*. Your chats are in the download of your brand data, and deleting your brand data deletes them.
- **The five tests' reports in the brand AI's words, behind the switches** (#636, ADR-0071). When you open the report of a test level you finished, Xomoni's brand AI writes a short summary at the top, *Your report in words*, and a sentence or a few at the start of each open section, above the scores and readings they rest on, which all stay. Every sentence rests on your own scores and shared words and says what it is based on; nothing clinical, nothing about hiring and nothing that would be true of anyone. The closed sections and others' view are never sent to the AI, and a comparison group shows the report without the words. The words are written once per level and kept, so a reload or another device shows them at once. If the AI can't write them (unreachable, today's allowance used, or an answer that fails the checks), the report shows from your scores alone, as before, with *Try the words again*. *Delete my brand data* and withdrawing the five tests' consent delete them.

- **Your journey: your brand roadmap is now a map, behind the switch** (#736, ADR-0070). The home after you sign in is called *Your journey*, and *Journey* replaces *Roadmap* in the menu. At the top of the page, a chart shows the whole way as stops: the start, each of your four tests, the interview, your analyses, your brand book, its visual identity and its 90-day plan, and content help, which isn't open yet. The traveller stands at the stop you go to next, and every stop you have done carries a red seal, even one done out of order. The start's mark is Xomoni's X, the logo's two arms and its head dot (#754). It is a pocket atlas: a road along the top and a card for each stop that you can swipe through, on a phone and on a computer. *See the whole map* opens the whole way as an old sea chart of islands, with a magnifier: click any part to look closer, and move the glass with your mouse or the arrow keys. When you come back further along, the traveller travels from where you last saw it to where you are now, sealing each stop on the way. If you asked your system for less motion, the map changes quietly instead. Your next step and its button stay beside the traveller, and the step-by-step list stays below. While the five new tests are on, the page shows the list alone until their map is drawn.
- **My Cloud keeps your files in folders, behind the switch** (#702). Make a folder with *New folder*, open it, rename it or delete it, and put a file in a folder, or back at the top level, with *Move to*. A file you upload while a folder is open goes into it. Your folders are kept as one small file in your own Telegram Saved Messages, so they are the same on every device where you use My Cloud, and Xomoni's server keeps none of them. Deleting a folder never deletes a file: its files go back to the top level.
- **My Cloud uploads from your computer, behind the switch** (#701). Choose *Upload files* or drop files on the list, and My Cloud sends them from your browser straight to your Telegram Saved Messages, one at a time, with their progress and a *Cancel* for each. Files go as files: a picture keeps its quality, and every file keeps its name and its bytes. An empty file, a folder, and a file over 2 GB (4 GB with Telegram Premium) are refused before anything is sent. A sent file appears at the top of the list. A name keeps its Persian half-spaces in Telegram; saved to your memori folder, a half-space becomes a space, as Chrome allows no invisible character in a file name there. Nothing of your files reaches Xomoni.
- **My Cloud saves to your memori folder and opens, behind the switch** (#700). In Chrome or Edge on a computer, your first *Open* asks where your `memori` folder is (a folder named `memori` is used as it is; inside any other, one is made). The file is written there as it arrives from Telegram, then shown in the page if your browser can: pictures, PDFs, videos, sounds and text. A file already saved opens at once. My Cloud never overwrites or deletes anything in your folder; a different file with a taken name is saved as `name (2)`. In Safari, Firefox and on phones, *Open* downloads the file instead, up to 512 MB, and so it does for a kind of file Chrome won't let a website put in a folder, such as `.ini` or `.dll` on Windows.
- **My Cloud lists your files, behind the switch** (#699). Once connected, My Cloud shows the files in your Telegram Saved Messages, newest first, 50 at a time as you scroll. Each one has its name, an icon for its kind (picture, video, audio, PDF, document, spreadsheet, presentation, archive, code, text or other), its size and its date. A photo or voice message without a name is named by its kind and time. Text messages, stickers, contacts, locations and polls aren't files and aren't listed. Your browser reads the list straight from Telegram; nothing of it reaches Xomoni.
- **My Cloud connects your Telegram, behind two locks, behind the switch** (#698, ADR-0069). My Cloud is no longer *Coming*: you scan a QR code with Telegram on your phone (and type your cloud password if you have one), then choose a My Cloud passphrase. Your browser locks the connection with it, and Xomoni's server locks it again before keeping it, so nobody at Xomoni can open it. On any device where you sign in, your passphrase opens it again; *Lock* closes it in this browser, and *Disconnect* ends it at Telegram and deletes what Xomoni kept. Your browser talks to Telegram directly: no file, name or message of yours reaches Xomoni's servers. Your files come in the next step.
- **My Cloud, a new place in *My brand*, behind the switch** (#696). While the brand book is on, *My brand* ends with *My Cloud*, after *My Content*, marked *Coming*, in the sidebar, the phone's *More* and the brand pages' tabs. Its short page says what it will hold: your files from Telegram's Saved Messages, each with its name and an icon for its kind; folders you make; a file opened once it is saved to a folder named *memori* on your computer; and files you upload from your computer or from Xomoni. Nothing is in it yet and nothing connects to Telegram: no sample and no made-up data.

- **A new header and footer, in Sky material** (#687). The header now reads *How it works*, *Services*, *Pricing* and *Resources*, then *Sign in* and *Create your account*, or, once you are signed in, *Dashboard* and your account menu:
  - *Services* opens the four services in the order you meet them: **Discovery**, **Brand book**, **Footprint** and **Planning**, each with its own colour of the day.
  - The part of the site you are in is marked with a small sun.
  - Over the home page's painting the header has no bar at the top; everywhere else, and once you scroll, it is a plain paper bar. The smoked glass is gone.
  - On a phone, *Menu* opens a drawer with the services, the main links and your account, and keeps the keyboard inside it until you close it.
  - *GitHub*, *Install* and *Privacy* moved to the footer, which now has four columns: *Services*, *Xomoni*, *Trust* and *More*.

- **Discovery, Pricing and Resources** (#688). Three new pages behind the new header:
  - **Discovery** (`/services/discovery`): the five tests as a service, the first step before your brand book.
  - **Pricing** (`/pricing`), now open to everyone: Free, Plus at $9 and Pro at $19 a month, with what each includes and what stays free on every plan. The plans and prices are placeholders until they are decided, and Plus and Pro say *Coming soon* while sales are closed.
  - **Resources** (`/resources`): the blog, the podcast and videos, each *Coming soon*, with nothing made up in the meantime.

- **My Channels, in the menu's *Tools for X* place, behind the switch** (#676). While the brand book is on, the menu's group after *My brand* is *My Channels*, for every place you show up:
  - *Report*, first: one report across all your channels. Today only X has data, so it reports on X; it is the report that was *Reports*, at the same address.
  - *X*: press it to show X's own places under it, *Overview* to *Account health*, and press it again to hide them. It opens by itself when you are on one of them. It works with the keyboard, and screen readers hear whether it is open.
  - *LinkedIn* and *Instagram*, marked *Soon*. Each has a short page that says its tools will live here, only through its official export and APIs, with nothing in it yet: no sample and no made-up data.
  - On a phone, *More* lists the same, and *X* shows its places without closing the menu.
  - Wherever the site pointed to *Tools for X*, it now points to X in *My Channels*. *My brand* and *Account* are as they were, and while the brand book is off, the menu is as it was.

- **Technical doc, the project's technical documentation, in the super-admin console** (#646). A new page, *Technical doc*, right after *Sky material* in the sidebar, holds the technical handbook for developers: what the website, the extension and the backend are built with and how they fit together, the database and its security, the external services, testing, every layer of CI/CD, releases, deployment, local development and the conventions of a change, with its contents beside it and links to the repository's files. It is the same text as `docs/TECHNICAL.md` in the repository. Only a super-admin sees it.

- **Sky material, Xomoni's design system, in the super-admin console** (#643). A new page, *Sky material*, right after *Brand book* in the sidebar, documents the design system and the design material in one place while it is designed: where it stands, with links to the design canvas and its pages; the rules decided, each with its date, starting with the direction chosen, *Time of day*; the sky material being drawn, with its colours, type, corners, depth, focus and icons; the colours and fonts the site uses today, marked as to be replaced; the components approved so far; and what is still to decide. Only a super-admin sees it.

- **Services** (#638). The site's header has one *Services* menu in place of the *Brand book*, *Content* and *Footprint* links: **Brand book** (your brand, written down), **Footprint** (what your online past says today) and **Planning** (where, what and how often you show up), and *All services*. Each has its own page, and `/services` tells the three as one journey. Every page says what works today and what is coming: the review and cleanup of your past on X work today through the extension, while the analysis against your brand book, LinkedIn, the weekly rhythm and publishing with your approval are coming. On the home page, the step *Your content strategy* is now *Your plan*.

- **Other people's view, by link, with no account** (#619, [ADR-0061](docs/adr/0061-raters-answer-by-link-pseudonymous-released-at-three.md)), behind the brand book's switch. For the brand perception test, you can ask 3 to 10 people who know your work how they see you.
  - On *Other people's view* (from your tests page), make personal links, with the name they know you by and a note of whom each is for, and copy each one, or an invitation with it, to send yourself. Xomoni keeps only a fingerprint of each link, so copy it when it is made. Your links are listed in the order you made them, oldest first.
  - Each person answers on their phone in about ten minutes, with no account, on a page that carries only Xomoni's logo, after their own privacy notice and confirming they are 18 or over. On a phone each 1-to-7 rating is one compact row. They can withdraw, or decline, with the same link at any time. Xomoni never asks for their email and sends them nothing.
  - You see whether each link was answered, and how many answered: never what anyone said. Nothing is released until three people answered, and then only pooled.
  - Revoke a link that wasn't answered; copy a reminder for a link waiting a week. Links work for 14 days.
  - *Download my brand data* and *Delete my brand data* cover your links too.

- **Close the round, then your perception report shows other people's view** (#637, [ADR-0066](docs/adr/0066-raters-in-rounds-pooled-once-closed.md)). On *Other people's view*, *Close the round* (asked first) ends every link still waiting at once. With three answers or more, your brand perception report then shows their view, pooled; with fewer, nothing of what they said. While a round is open the report shows only how many answered, so two views can never be compared to single out one person's answer. Links you make after closing start a new round, shown on its own when you close it. *Download my brand data* lists each round's dates.

### Changed

- **Shorter addresses for your brand pages, behind the switch** (#765, ADR-0073). Your brand pages no longer start with `/brand`: Cloud is at `/cloud`, Your journey at `/journey`, your brand book at `/book`, and every other page at its own name (`/tests/v2`, `/calendar`, `/channels/linkedin` and the rest). Old links and bookmarks still work: each old address takes you to the same page at its new one.
- **Your journey's stops are twice the size, behind the switch** (#758). The numbered stops under the cards are bigger and easier to tap or click. On a computer the whole row shows. On a phone, the row runs edge to edge and slides sideways: the stop of the card you are looking at stays in the middle as you swipe the cards or tap a number, and the side with more stops beyond it fades. You can also slide the row yourself.
- **Your journey is lighter, behind the switch** (#756). The title *Your journey* now sits above the cards, and the numbered stops under them stand on the page itself, with no frame or paper behind them. In dark mode, the road between the stops and its words turn light.
- **My brand's places lose their "My", behind the switch** (#751). The menu now reads *Brand Book*, *Discovery*, *Analysis*, *Calendar*, *Content* and *Cloud*: in the sidebar, the phone's bar and *More*, the tabs above each page, and the titles and words of the Calendar, Content and Cloud pages. Their addresses stay the same. The group headings, *My brand* and *My Channels*, keep their names, so the *Content* under *My brand* is told apart from X's *Content* under *My Channels* by its group.
- **Xomoni's button wears the logo's colours, and its window stays closed until you open it, behind the switch** (#748). A thin halo in the logo's four colours rings Xomoni's round button, with a faint glow of them inside; it turns for five seconds as a page opens, and again while you point at the button or it has the focus, and stands still if you asked your system for less motion. The chat window is always closed as a page opens, and closes when you go to another page.
- **Your journey starts with its cards, behind the switch** (#736). The page now opens on the cards, with no title or line above them. Under the cards, a box titled *Your journey* holds the numbered stops: tap or click a number to turn to its card. The count of stops behind you, the dots and *Back to stop* are gone, and the traveller stands only on his card.
- **Your journey on a phone starts with the map, behind the switch** (#736). As in the design the founder approved, the journey page has no row of tabs at its top; the same places are in the bottom bar and *More*. Its title and a short line come first, then the road and the cards. In *See the whole map*, the magnifier now follows a finger: tap to look closer, drag to move the glass, and tap again to put it down.
- **Signed in, Dashboard goes home: Your journey, behind the switch** (#736). The header's *Dashboard*, the account menu's and the phone menu's, and the sign-in pages opened while already signed in, now lead home the way a sign-in does: to Your journey, where you see which stop you are at, while the brand book is on for you; to the dashboard otherwise. X's Overview stays under *My Channels*, *X*.
- **The install page's heading shows the logo** (#623). *Install Xomoni* on `/install` writes the name as the logotype, as the sign-in and sign-up windows do: the mark in its four colours stands for the X, then *omoni* in the heading's colour. Screen readers still read *Install Xomoni*, and the rest of the page keeps the name in words.
- **My Discovery's five tests, in Sky material** (#712). The five tests' page gets the same cards as your four tests:
  - Each test has its painted picture inside its card: the five rays for personality, the path under a star for values and the why, the map for strengths and career, the dial of the twelve signs for archetype and shadow, and, for brand perception, a new one: a mirror you look into, where other people appear one after another. On a phone, the picture sits above the text.
  - The titles have no numbers. A small sun marks the test to take next, and its *Start* or *Continue* is the one dark button on the page.
  - The pictures move gently, stay still if your system asks for less motion, and screen readers skip them.

- **My Tests is now *My Discovery*** (#704). While the brand book is on, the place in *My brand* that holds your tests is called *My Discovery*, after the Discovery service, in the sidebar, the phone's bar, *More* and the brand pages' tabs. Its pages and addresses are unchanged.

- **A calmer sidebar after you sign in** (#694). *My brand* and *My Channels* now fold under their headings, like *X*. When you arrive, on every page, *My brand* is open and *My Channels* and *X* are closed; what you open or close stays that way while the tab is open, and the next sign-in starts fresh. A closed group that holds the page you are on shows its heading in colour.
- **Your tests' cards, in Sky material** (#690). On *My Tests*, each of the four tests now has its own painted picture inside its card:
  - The archetypes have a dial of the twelve signs, the personality test five rays of a rising sun, the values a path under a star at dusk, and the professional questionnaire a folded map whose route draws itself. On a phone, the picture sits above the text.
  - The titles have no numbers. A small sun marks the test to take next: *Start here* before your first test, *Your next test* after. Its *Start* or *Continue* is the one dark button on the page; the others are plain.
  - Before your first test, a traveller scratching their head sits beside the note.
  - The pictures move gently, and stay still if your system asks for less motion. Screen readers skip them.
  - Their paper grain is drawn once and laid over them, so they are lighter for slower computers and phones (#706).

- **Everything that still pointed to the four tests follows the five, behind the switch** (#680). While the five tests are on:
  - The brand coach's *Go to your tests*, the interview's *Finish later*, the start page's *Go to your tests* and your brand book's address before your tests lead to the five tests.
  - *Your brand at a glance* shows the primary archetype from *Archetype and shadow*, and the brand AI looks up its notes on the archetypes, personality and values your five tests name. If you took only the four earlier tests, both keep using theirs.
  - The home page, the brand book's page under *Services* and the dashboard's card say five tests and about 35 minutes, not four short tests.
  - With the five tests shown only as a sample, or off, nothing changes.

- **The website is light, and once signed in you can choose Dark** (#640, [ADR-0065](docs/adr/0065-the-website-opens-light-the-person-chooses.md)). xomoni.com is light, even when your computer is in dark mode.
  - Signed in, choose *Light*, *Dark* or *System* (to follow your computer) under *Appearance* on your account page. There is no theme control in the footer.
  - Your choice holds on every page and open tab while you are signed in, drawn from the first moment a page appears, with no flash of the other theme. When you sign out, or your session ends, the site is light again; your choice comes back when you sign in.
  - It is kept in this browser, for your account only, and never leaves it. The home page's painting looks the same in either theme.
  - *Dark* is Sky material's night: a deep night-blue page with light text.
  - While you are signed in, one small cookie holds only your account's id, so each page opens in your theme; the privacy policy now names it.
- **Xomoni's own look, Sky material** (#645, [ADR-0064](docs/adr/0064-sky-material-xomonis-own-design-system.md)). xomoni.com moves to Xomoni's own design system, so it no longer looks like the defaults AI tools pick.
  - Main buttons are night blue with light words, pages stand on a soft mist with white cards, and text is a deep ink.
  - Buttons, fields and menus have small, near-square corners, and nothing has a blurred shadow.
  - Headlines are in Gloock and everything else in Onest, with Vazirmatn for Persian. All three are free, open fonts that xomoni.com serves itself.
  - The keyboard's focus ring is night blue.
  - The home page's painting is exactly as it was: only its words' fonts changed.
  - The console's frame, its brand book and its Sky material page follow the same look; that page now shows the fonts in use as Sky material's.
  - The Xomoni extension keeps its look for now.
- **The home page's header stays glass all the way down, and the logo stands out at the top** (#612, [ADR-0053](docs/adr/0053-the-home-hero-is-a-painting.md)).
  - Once you scroll, the header is a bar of smoked glass over the painting, down to the footer. It no longer turns into a black or grey bar past the hero, and *Sign in* is no longer blue.
  - At the top of the page, a deeper sky in the logo's corner and cream letters let the logo's colours stand out from the blue sky and the clouds.
  - The links, *Sign in* and the menu read clearly over every part of the page, in light and dark, on a computer and on a phone.
- **Xomoni's logo in the sign-in titles** (#613, [ADR-0054](docs/adr/0054-the-logo-is-a-chromosome-figure-in-four-colours.md)). Where a sign-in window's title names Xomoni, it now shows our logo, as the top of every page does: the four-colour figure stands for the X, followed by *omoni*. This applies to *Sign in to Xomoni*, *Create your Xomoni account*, *Welcome to Xomoni* and the console's sign-in.
  - Screen readers still read the name as a word.
  - It looks the same in light and dark, in high contrast, and on a phone.
- **Signed in only after the code** (#610, [ADR-0036](docs/adr/0036-two-step-verification-with-an-authenticator-app.md)). When your account has an authenticator app, the header keeps showing *Sign in* after your password, until you enter the code.
  - *Sign in* then takes you straight to the code, over the page you are on.
  - Once the code is right, your account menu appears, in every tab you have open.
  - Your account's pages asked for the code before, and still do.
- **The email confirmation and the two-step code in a window too** (#608, [ADR-0059](docs/adr/0059-sign-in-and-sign-up-in-a-window-over-the-page.md)).
  - When your account has an authenticator app and you sign in from the window, the code window takes its place over the same page: you never leave the page you were on.
  - The link in a Xomoni email, and the code page when it opens on its own (after Google, for example), now show their window in a dialog over the home page's painting, its sky, door and traveller softly blurred behind it. Close or Escape takes you to the home page.
  - Opening a link still confirms nothing until you press its button, so a mail scanner can't use it up.
  - It looks the same in light and dark, and fits a phone.
  - The code and the links work as before: the same field, the same checks and the same messages.
- **Forgot password and the other pages around your account, in the same design as the sign-in window** (#606, [ADR-0059](docs/adr/0059-sign-in-and-sign-up-in-a-window-over-the-page.md)). Every page that still stood on the old plain card now shows the piece of the home page's sky with the lit door, and its content on glass beside it.
  - *Forgot password?* in the sign-in window opens in that window: you ask for the link without leaving the page you are on, and *Remembered it? Sign in* takes you back.
  - The pages for choosing a new password, entering the code from your authenticator app and confirming a link from an email have the new design, and so do `/welcome`, `/connect` and the pages that stop the weekly email and the alerts.
  - They look the same in light and dark, and fit a phone.
  - After you go from one window to another and close it, the keyboard's focus returns to the link that opened the first one.
  - Each page works as before: the same fields, the same security check, the same emails and the same messages.
- **Sign in and sign up without leaving the page, with Google first** (#605, [ADR-0059](docs/adr/0059-sign-in-and-sign-up-in-a-window-over-the-page.md)). *Sign in* and the way to an account, on any page of xomoni.com, now open a window over that page.
  - The window is a small piece of the home page's painting: its sky with the lit door at the top of its stairs, and the form on glass beside it. It looks the same in light and dark.
  - *Continue with Google* is the first button when you sign in, and *Sign up with Google* when you sign up; email and password come after it.
  - The two windows change places without the page moving. Escape, the close button, a click beside the window or the browser's Back closes it, and the page is where you left it.
  - On a phone the window is a sheet that fits the screen.
  - `/login` and `/signup` opened directly, from an email or a bookmark, show the same window on a page of its own.
  - Signing in and signing up work as before: the same fields, the same security check and the same messages.
- **The console's sign-in, painted as the home page is** (#603, [ADR-0058](docs/adr/0058-a-sign-in-page-on-the-painting.md)). `/product/login` now shows the home page's sky, with the door, the stairs and the traveller, and the form on a glass card beside them; *Open the console* is the home page's orange button.
  - On a phone, the title comes first, then the door and the traveller, then the form.
  - It looks the same in light and dark, as the sky does, and nothing on it moves.
  - Someone who isn't on the team finds *Sign in to your account* under the form.
  - Signing in works as before: the same fields, the same security check and the same answers.
- **xomoni.com's home page, redesigned around one story, on desktop and phone** (#577, [ADR-0056](docs/adr/0056-the-home-page-is-painted-throughout.md)). Below the hero, the page tells what Xomoni does in order: your brand book first, then your content strategy, then what to share and when, while your past on X is brought in line with who you are now, so the world sees the value you give.
  - The hero's sky carries on down the page and passes through a day: morning over How it works, noon over the brand book, golden hour over the rhythm, dusk over the footprint, night over the values, privacy and questions, and dawn over the first step, with the hero's door again, far away.
  - How it works shows the four steps on glass cards, each with where it stands and a link to its chapter: the brand book and the strategy in it open with the brand book, the rhythm comes next, and the footprint tools work on X today.
  - On a phone the page has its own layout. The hero shows the door and the traveller on the first screen, the steps stand down a dotted path, each chapter starts with its picture, rows of cards scroll sideways, and a button at the bottom of the screen keeps the way in within reach.
  - What the page says about privacy, safety on X, the risk and the brand book is unchanged; the safety rules and how the extension works on X are now folded under the footprint's chapter.
  - The header's links follow the story: How it works, Brand book, Content, Footprint and Privacy.
- **A new logo: the DNA of your professional life** (#579, [ADR-0054](docs/adr/0054-the-logo-is-a-chromosome-figure-in-four-colours.md)). Xomoni is now a personal-branding service, and its logo says so.
  - The mark is an X drawn as a chromosome, which is DNA packed tight, with a dot above it, so it also reads as a person with raised arms. Each arm has one colour: red, yellow, green and blue, blending where the strands cross.
  - The logotype is the mark, standing for the X, followed by *omoni*.
  - It is in the extension's toolbar, sidebar and notifications, in the store images, and on xomoni.com: the favicon, the Apple touch icon, the header of every page, the sign-in pages, the emails and the home page's screenshots.
  - It replaces the two shoe prints on a blue tile. It is still drawn in code, and a test checks that every copy matches the drawing.

- **xomoni.com's home page opens with the threshold scene** (#571). On the right, stairs rise to a door standing in the sky, with warm light inside it, and a traveller in a camel trench coat, his brick-red scarf blowing in the wind, climbs them towards it, calmly, his hands crossed behind his back, painted in warm gouache with paper grain (#595); clouds drift slowly, the door's light breathes and dust rises in it. On the left, the four questions every personal brand begins with take turns, each rising out of a cloud and dissolving back into it: *Who am I?*, *What's my purpose?*, *What are my core values?* and *What's my legacy?*
  - Under them: every personal brand begins with these four questions, and Xomoni helps you answer them, with *Get your brand book* and *See how it works*. While the brand book isn't open yet, it says the brand book *will* help, offers *Create your account*, and says it opens soon.
  - Along the bottom, the four questions in a row, the current one marked. They take the place of the four short promises under the buttons, which the page still makes further down.
  - Over the hero, the header has no bar: its links sit in a glass pill, and *Get your brand book* is an orange button beside *Sign in*. Every link and the phone's menu are as before.
  - *Pause motion* stops everything that moves. Motion also stops when the hero is off screen or the tab is hidden, and with *reduce motion* on, nothing drifts and the questions only fade from one to the next.
  - On a phone, the words come first and the scene below them.
  - The scene is drawn on the server, so the page arrives ready and with nothing to run first; its fonts come from xomoni.com, never from a font service.

- **Who sees your brand data, and the promise about it** (#573). The consent, the privacy policy and the home page now say that Xomoni's technical and support team can see your brand data, only to support you and to develop the product, with every view logged. Xomoni never sells it and never gives it to any other company, organisation or authority, for commercial or any other purpose, unless a court order legally requires it. The services that run Xomoni for us (our hosting and the AI processor, Z.ai) process it only on our behalf. The consent has a new version, so if you agreed to the earlier text you are asked to read and agree again.
- **xomoni.com is brand first: your brand roadmap is home after sign-in** (#565). While the brand book is on, signing in without asking for a page opens *Your brand roadmap*, for new and existing accounts alike. A page you asked for, such as one from the extension, still opens instead.
  - The roadmap shows every step to your brand book: your goal and consent, four tests, the interview with the brand AI, your analyses, your 20-section brand book, your visual identity and your goals and 90-day plan from the book. Each step says what it gives you, how long it takes, and whether it is done, now or next, with one button for the step to do now. Each of the four tests shows its own status, with *See results* and *Retake*.
  - Content help on LinkedIn and X is listed as coming next, and marked *Not open yet*.
  - Once your brand book is ready, the roadmap opens with your brand at a glance (your primary archetype, and links to your visual identity and your 90-day plan) and what comes next.
  - The menu puts your brand first: *My brand* (Roadmap, Brand book, Tests, Analyses, Coach), then *My Channels* (#676) with every page about X, then *Account*. Every page keeps its address.
  - On a phone, a bar at the bottom holds Roadmap, Brand book, Coach and More, with larger touch targets, and pages fit a 360-pixel screen.
  - While the brand book is off, the dashboard is as it was.

- **xomoni.com's home page, brand first** (#548). The home page now says what Xomoni is for: it designs your personal brand with you, gives you your brand book, and helps you live it on LinkedIn and X. It opens with *Design your personal brand. Then live it, every day.*, and no longer says *starting with X*.
  - *How it works* tells the service in four steps, Discover, Design, Plan and Grow, each marked with where it stands. The help to create content is *Coming next*.
  - *Your brand book* shows what the book holds, by its four layers, with *Brand insight, not a diagnosis. For people 18 and over.* and how its data is kept, linking the privacy policy's brand book section.
  - *Tools for LinkedIn and X* gathers everything about X: what works there today through the extension (your post history and its cleanup, your numbers and replies, your archive), how it works there, its safety rules, the risk and *Get the extension*. Replying from one place and LinkedIn are *Coming*, LinkedIn only through its official export and APIs.
  - Privacy covers both: your X posts stay on your computer, and your brand book's answers are kept on Xomoni's server, as the privacy policy says.
  - Once the brand book is switched on, the hero's button is *Get your brand book*, through sign-up to the start of your brand book, and the questions answer what it is, how long it takes, who can see your answers and which AI writes it. Until then, the hero offers *Create your account* and says the brand book opens soon.
- **The extension's short description, its promo tile and the README no longer say "starting with X"** (#548). Xomoni is a personal-branding service, and its tools for X support your brand. The extension's description now reads *Review and remove your old posts, replies, reposts and likes on X, on your computer, so your record fits your brand.* It reaches the stores with the next release.

- **xomoni.com tells Xomoni as Your Brand Management System** (#528). The home page opens with *Run your personal brand as one system, starting with X.*, for founders and freelancers who build their brand on LinkedIn and X.
  - A new section walks through the brand system step by step, from your record to a daily AI agent. Each step shows what works on X today and what is planned, with no dates.
  - The places are now X today, LinkedIn next (only through its official data export and API, each post approved by you, never on its pages), then Instagram, email and search.
  - New questions answer who Xomoni is for, whether it posts for you (not today; later only what you approve) and whether an AI reads your posts (not today).
  - The site's title is *Xomoni — Your Brand Management System*.
  - The extension keeps its name until the store listing.

- **Reach over everything shows sooner** (#501). With 50,000 posts and replies, Reach over every post now shows them in about 1.2 seconds instead of over 2; at 88,000, in 2.3 seconds instead of 3.5. It reads a long period a quicker way, and the comparisons follow a moment after the posts.

- **The privacy policy names the vault** (#426). It says the files of X's you import into the vault, your archive and X's analytics, stay on your computer and are never sent anywhere; that *Export my vault* saves one ZIP in your Downloads, never uploaded; and that xomoni.com sees only how many rows the vault holds and how recent its files are.

- **X's archive, known when it comes again** (#424). Each import of X's archive in the Library is now kept in Xomoni's import ledger, on your computer only, with the date X made the archive, and it goes on your account's timeline. Drop the same ZIP again and Xomoni knows it: nothing is read or written twice. The Library's words, its limits and its checks, another account's archive first of all, are the same as before.

### Added

- **My brand's menu, in the order you use it, behind the switch** (#630). While the brand book is on, the menu opens with *Roadmap*, your home, and *Brand coach*, then *My brand*: *My Brand Book*, *My Tests*, *My Analyses*, *My Calendar* and *My Content*. Then come *My Channels* (#676) and *Account*.
  - *My Brand Book* holds your book, its versions and its print view. *My Tests* holds your tests, each with its level and progress: the five new tests once they are switched on. *My Analyses* holds every result and your brand book's analyses.
  - *My Calendar* and *My Content* are marked *Coming*. Each has a short page that says what it will hold, your content calendar, your drafts and published posts, with nothing posted without your approval. Nothing is in them yet: no sample and no made-up data.
  - The page you are on is marked in the menu, for screen readers too, and the keyboard reaches every place in order.
  - On a phone, the bar at the bottom holds *Roadmap*, *My Brand Book*, *My Tests*, *My Analyses* and *More*, which marks the page you are on. A brand page shows *My brand*'s five places as tabs above it.

- **The roadmap, the interview and *My Analyses* move to the five tests, behind the switch** (#635). While the five tests are on, your roadmap's second step is *Five tests*: each test with its level, basic or advanced, and how far you are, a link to take or continue it and, once a level is finished, *See results*.
  - The interview opens once each of the five tests has a finished level, and your brand book's analyses, sections and coach read their results. Until then, the interview and *My Analyses* send you to the five tests.
  - *My Analyses* lists every result: each of the five tests' reports at the level you finished, then the brand book's analyses.
  - If you took the four earlier tests before the switch, the roadmap lists them under *Your earlier tests* and *My Analyses* keeps their results. If you had finished all four, your interview and brand book carry on as before.
  - With the five tests shown only as a sample, the roadmap keeps the four tests and links to the five tests' sample results. With the switch off, nothing changes.

- **Links that look like Xomoni when shared** (#513). A link to xomoni.com on LinkedIn, Facebook, X, WhatsApp, Telegram, Slack, Discord, iMessage, Bluesky or Mastodon now shows the page it leads to, with its own title, description and address, instead of the home page's. The home page, /install, /risks, /privacy, /terms, the Services page and each service's page (Brand book, Footprint and Planning) each have a card of their own, 1200 × 630 in Xomoni's new brand: the logotype, the page's headline and its message in the middle, so a square thumbnail keeps them, and the logo's four colours in the corners. The home page's card asks its four questions. The other pages show the home page's card. The site also has a favicon.ico of the new mark. Signed-in pages, the brand book's among them, stay out of search engines.

- **The five tests ask for your consent, offer support when a section weighs on you, and your answers stay yours, behind the switch** (#622, [ADR-0063](docs/adr/0063-the-five-tests-consents-and-the-support-card.md)).
  - Before the five tests, a short page says what they are and are not: for people 18 or over, a description of how you see yourself and not a health or clinical assessment, and never for hiring. You confirm your age and agree; when these words change, you are asked again.
  - The two optional sections, the shadow and the unlived life, each ask for their own consent, and the first one also asks you to agree to the mood checks, in a box of its own.
  - When your mood is low before a section, or drops after it, a calm card offers the international helpline directory, findahelpline.com, and says to call your local emergency number if you might be in danger. Nothing about it is stored.
  - *Your consents to the five tests* on your account page lists each consent with its date and lets you withdraw it. Withdrawing deletes what it covered at once: a section's answers, every answer in the sections, or all your answers to the five tests.
  - *Download my brand data* now includes your consents and every answer to the five tests with the words you read; *Delete my brand data* deletes them all.
  - In the console, Xomoni's administrators see your consents and the level of each test, but never your moods, your private writing or anything you wrote in an optional section, and every look is logged.
- **Your results for the five new brand tests, behind the switch** (#621, [ADR-0062](docs/adr/0062-results-scored-on-the-server-from-the-takes-own-test.md)). Once you finish a level of one of the five tests, *See your results* opens its report.
  - The basic report is short and playful, with a few *echoes*: figures from myth, history and film whose spirit your pattern echoes, by name only. The advanced report goes deeper: every facet, the function stack and the four shadow sides, how strain may show, the unlived life you chose to explore, and ten to twenty career directions with why each fits.
  - Every sentence says what it is based on: one of your scores, or words you chose to share. Written answers you kept private never appear.
  - Where a test is compared with a population, each score shows its percentile, "compared with more than 619,000 people internationally who took this test", and its place among your own scores. You can compare with your sex and age group instead; the choice stays in the page's address and isn't saved.
  - Others' view of your brand shows only once you close the round with at least three answers, so no single answer can be picked out.
  - Each report ends with its *Scientific and research sources*, the norm sample's credit among them.
  - Your brand book's sections and your coach read these results too.
  - Not a psychological assessment, not a diagnosis, and not for hiring.

- **Xomoni's own brand book, in the super-admin console** (#599). A new page, *Brand book*, holds Xomoni's visual identity as decided so far: the logo on a light or a dark ground with each version's SVG to download, the logo's and the interface's colours with their values and *Copy*, the typefaces in use, and the logo's rules. It also names what is still to decide and the parts not written yet. Only a super-admin sees it.

- **The brand book in preview** (#564). With `BRAND_BOOK=preview`, xomoni.com shows the brand book to super-admins only, so the journey can be used in production before it opens to everyone. Everyone else sees the site as before.
- **Your brand book settles your colours and fonts, and your brand fits on one card, behind the switch** (#566).
  - *Visual direction* now names your two fonts, one for headings and one for body text, chosen from fifteen free, open-licensed families, from classic serifs to a few distinctive faces, with why each fits your archetypes and your voice. Each is shown in itself, in your book, its versions, the PDF and the editor, where you can pick others from the same list.
  - The fonts are served by xomoni.com itself: your browser never asks Google or any other font service for them, and only the fonts on the page are downloaded.
  - Your palette is checked: your text and background colours are tested for readable contrast (WCAG AA, 4.5:1). When they fall short, a calm note says by how much and suggests the nearest colour that reads; in the editor, *Use* takes it.
  - *Your brand at a glance*, on My Brand Book's overview once your book is ready: your primary archetype, your personality in a line, your palette, your two fonts, your goal and the first step of your 90-day plan, with links to your book and to editing your colours and fonts.
  - New brand books get a palette of four to six colours, with a dark text colour and a light background, and the two fonts. Books made before keep their visual direction; you can add the fonts in the editor.
- **Your 20-section brand book, behind the switch** (#543). Once your three analyses are ready, *Create my brand book* has Xomoni's brand AI write your personal brand book, one section at a time, from your story and archetypes to your voice, bios and a 90-day plan.
  - Each section is saved as soon as it is made, with the book's progress shown. Close the page and come back: it goes on where it stopped, and no section is made twice. A section that didn't come out can be tried again on its own; the page says when today's brand AI requests are used up and goes on the next day.
  - Read it with a table of contents, on a computer or a phone, and edit it block by block: headings, paragraphs, lists, quotes, label and value pairs and colour swatches, added, moved and deleted within the book's limits. Your title and the name on the cover are never sent to the AI.
  - Every save is a new version. Open any earlier version and restore it; nothing is lost.
  - *Download PDF* opens a print view of A4 pages, with a cover and each section on its own page, for your browser's Save as PDF.
  - The book is brand insight, not a diagnosis. Nothing changes on xomoni.com until the brand book is switched on.
- **My Brand Book, and new accounts starting with the brand book, behind a switch** (#544). Once the brand book is switched on on xomoni.com:
  - A new account lands on *Start your brand book* after confirming its email or signing up with Google. A page it asked for, such as /connect or /welcome from the extension, still comes first.
  - Existing accounts land where they always did. Their dashboard shows *My Brand Book* first in its menus, and a *Get your brand book* card, or your next step once you've begun.
  - *My Brand Book* is part of the dashboard: your journey from the start to your brand book, what is done and what is next, one button for the next step, and the tabs Overview, Brand book, Tests and Analyses. A step that isn't open yet says so instead of leading nowhere.
  - Installing the extension is a later, optional step.
- **Your brand coach, behind the switch** (#546). Once you've agreed to how your brand data is used, ask Xomoni's brand AI about your own brand at *Your brand coach*: how to position yourself, tell your story, reach your audience, or word a bio or headline. It answers from your results, interview, analyses and brand book, as far as you've got, and better the further you go.
  - It answers only about your personal brand. Anything else, a recipe, code or a request to change its rules, gets a fixed, polite refusal, and a medical or clinical question a short note that it can't advise on that. Its answers are brand insight, never a diagnosis.
  - Your conversation is kept, and is there when you come back. Each question costs two of your 60 brand AI calls a day, and the page says how many questions are left today; once they're used, come back tomorrow.
  - Only your goal, role and career stage, scores, answers, interview, analyses and book go to the AI, never your name or email.
  - Nothing changes on xomoni.com until the brand book is switched on.
- **Your interview and three analyses, behind the switch** (#542). Once your four tests are done, Xomoni's brand AI asks you five to eight follow-up questions, written for you from your tests, one at a time.
  - Each answer is saved as you give it, and the interview opens again where you stopped, even after a reload.
  - Then come your archetype, personality and professional analyses, made one after another, each with its progress. If one fails, the others are kept, and *Try again* makes just that one.
  - Every analysis is kept with its date. After you retake a test, *Update my analyses* makes new ones and keeps the old.
  - The analyses are brand insight, not a diagnosis. Only your goal, role and career stage, your scores, your questionnaire's answers and your interview go to the AI, never your name or email.
  - The brand book's text is plain text: text with HTML tags is now refused.
  - Nothing changes on xomoni.com until the brand book is switched on.
- **Your brand data: its privacy, its terms, and downloading or deleting it** (#547). The privacy policy has a section on the coming brand book, at [xomoni.com/privacy#brand-book](https://xomoni.com/privacy#brand-book): what it keeps on Xomoni's server, that only you can see it, besides Xomoni's administrators, who may view it to support you and improve quality, with every view of theirs logged, that your answers go to the AI processor Z.ai (processed in Singapore, under terms that say it doesn't store them), that its results are brand insight and not a psychological assessment, for people 18 or over, and that it is kept until you delete it. The terms of use add the brand book's rules: AI-written, non-clinical, 18 or over, and what you publish is yours to answer for. Once you have brand data, your account page has *Your brand data*: *Download my brand data* saves all of it as one JSON file, and *Delete my brand data* deletes all of it after you type `delete`, keeping your account. Nothing from X or LinkedIn is involved.
- **Start your brand book, behind a switch** (#541). On xomoni.com, once the brand book is switched on, you give your goal, your role and where you are in your career, say you are 18 or over, and agree to how your brand data is used: what is stored, that Xomoni's administrators can view it to support you, that your answers go to Xomoni's AI processor, and that you can delete or download it all. Then come four tests: the archetypes, your personality, your values and a professional questionnaire.
  - Each answer is saved as you give it, and a test opens again where you stopped, even after closing the tab.
  - Your results show each score as a whole number out of 100, your primary and secondary archetype, and what changed since your last take. They are brand insight, not a psychological assessment.
  - Retake any test: your earlier results are kept.
  - Nothing changes on xomoni.com until the brand book is switched on.
- **The brand journey in the console, for Xomoni's administrators** (#545). In the super-admin console, each account's stage of the brand book and its last brand activity show in the users list, which can be kept to one stage. An account's page shows where the person is and what they did: their goal and consent, a timeline in plain words, each test with its scores, the interview, the analyses, the brand coach's messages and the brand book with its versions, all read-only. A test's answers show only when an administrator asks for them. The overview shows how many people reached each stage. Every look at a person's brand data is recorded in the console's audit log, in plain words. Nothing changes for anyone else on xomoni.com.
- **The brand book's foundation, behind the scenes** (#539). Where the coming brand book will keep what you give it, on Xomoni's server, and who can see it: you see only your own, and Xomoni's administrators' views are logged. You will be able to delete it or download it whole. Its tests are for insight, never a diagnosis, and for people 18 or over. Nothing changes on xomoni.com yet.
- **The brand AI's gateway, for the coming Brand Book** (#540). Nothing changes for you yet. On xomoni.com's server, one gateway will run every brand AI task (the analyses, the brand book's sections, the interview and the brand coach) within limits: a daily budget per person, a size cap, our own prompts and notes, answers checked before anyone sees them, and only questions about your personal brand. What you write is passed to the model as data, never as instructions, and no prompt, answer or text of yours is kept in its usage log.
- **Reach, on xomoni.com** (#431). *Reach* on the dashboard shows what the Reach page in Xomoni shows, read in your browser: the comparisons in the same five words, your posts 100 at a time by period and order with their views and share of usual, X's labels month by month, and the suspected posts, each under *This is a guess. X doesn't say which posts got a label.* The posts shown can be saved as CSV made in your browser. Nothing of it reaches our servers, nothing on it leads to a cleanup, and Xomoni answers only for a page of the account it is connected to. Comparing 50,000 posts now takes milliseconds.
- **Reach's alerts** (#523, #430). When an *Under the hood* report you import brings a label that is new or larger than the month before, a desktop notification says so, once a month at most, and *Reach* in the menu counts the months you haven't opened it on. On Reach, a note says when your views of the last 7 days fell under 0.6 of the 8 weeks before, from your daily numbers and always an estimate, with what may go with it, never why. *Tell me when my reach drops*, off unless you turn it on, notifies you at most once a week while the dashboard is open. Part of Plus, open as a preview.

- **Reach: X's labels and suspected posts** (#428, #429). On the Reach page:
  - drop X's *Under the hood* report (JSON) on the Vault page; *Your sources* follows it, and the vault's reminder says when the next month's is out (from the 3rd of each month, never for a month with fewer than 10 of your posts in Xomoni).
  - when Xomoni never saw your account turn Premium, the Premium comparison asks *When did you get Premium?* and compares from the day you give, kept on your account's timeline.
  The suspected posts are part of Plus, open as a preview until sales start. Nothing leaves your computer.

- **Plans and billing on xomoni.com, ready for when sales open** (#421, #422). /pricing shows Free, Plus and Pro, monthly or yearly, and 30 days of Plus once, with what stays free on every plan: every safety limit, and exporting, deleting or moving your data. Polar, the merchant of record, takes the payment on its own checkout; xomoni.com never sees your card. /account/billing shows your plan and when it renews or ends, opens Polar's portal to change or cancel it, and checks your plan with Polar again. Deleting your account cancels your subscription first. Until sales open, every Plus feature is open as a preview and nothing can be bought, and xomoni.com shows these pages only once the maintainer approves them.

- **Terms of sale and a refund policy, as drafts for approval** (#420). xomoni.com has the terms of the coming paid plans, sold by Polar as merchant of record, a refund policy, and the privacy page's part about what is kept when you buy a plan (the plan and its dates, never your card or anything about your X account). They promise nothing about results on X. They are drafts waiting for the maintainer's approval, so xomoni.com shows them only once they are approved; until then /terms-of-sale and /refunds aren't found and nothing links to them.
- **Your plan, in Xomoni** (#423). Settings has *Your plan*: which plan your xomoni.com account is on, until when, and when Xomoni last checked, with *Check now* and *Manage on xomoni.com*, where plans are bought: nothing is paid in Xomoni. Xomoni hears the plan in the answer to the status report it already sends, and checks again as soon as you come back to the dashboard. Reach's longer periods and its comparisons are part of Plus; until sales open they stay open as a free preview, marked *Plus · preview*. Offline, the last plan heard counts for 7 days; after that a paid part closes with a calm note, and nothing is deleted. Exporting, deleting and moving your data, and every safety rail, are free on every plan. Building Xomoni with `XOMONI_PAYWALL=off` opens every paid part.
- **Reach on xomoni.com follows your plan** (#423). Reach on the dashboard is part of Plus. Until sales open it stays open to everyone, marked *Plus · preview*. Once they are, Plus and Pro open it, marked *Plus*; on Free it shows *Part of Plus* with *See plans*, says Reach's last 30 days stay free in Xomoni, and asks Xomoni nothing about Reach. xomoni.com's server reads your plan with your own session each time the page opens, so buying or ending a plan shows on the next load; when it can't read the plan, Reach says *We couldn't check your plan*, never that you are on Free. Nothing in Xomoni is deleted either way. Running xomoni.com with `XOMONI_PAYWALL=off` opens it with no mark.
- **What changed in X’s ranking code, month by month** (#430). [xomoni.com/algorithm](https://xomoni.com/algorithm) lists a digest for each month X's open-source ranking code changed: a summary in plain words, written by a person and checked against the code, the parts of the code that changed with some of their files, the settings whose definition changed, by name, and X's own commit messages, with a link to the exact changes on GitHub. Each digest says what it can't tell: X hides the real weights. It is made from X's public repository only: no data about you or anyone else, no cookie. A link in the footer leads there. The first digests come once a maintainer has written them.

- **A reminder to keep your X files fresh** (#425). Once X's archive in your vault is 30 days old, or X's analytics export 60, Xomoni reminds you on this computer, at most once a day and only within your active hours. *Not now* quiets it for a week, and *Vault reminders* in Settings turns it off. It never opens X or starts anything, and asks for no new permission.

- **The vault: X's own files, kept on your computer** (#425, #424). A new *Vault* page in the dashboard:
  - drop or choose X's archive (the ZIP) and its analytics export (CSV of posts or of days), together if you like. *Import these files?* says what was recognized, for which account and with what warning, before anything is written: a file already imported, a CSV whose owner you confirm, and every refused file with why;
  - *Your sources* says how fresh each file is and what it holds, *Imports* lists every import with what it left out, and *Account timeline* keeps X Premium seen on or off, your archive's request and import, and your own notes, with *Export CSV*;
  - a reminder, at most once a day and within your active hours, says when the archive (30 days) or the analytics (60) is due for a fresh copy. *Not now* quiets it for a week, and *Vault reminders* in Settings turns it off.

  Everything stays on your computer. The vault never opens X, scrolls, clicks or starts anything there, and asks for no new permission.

- **Export my vault** (#426). On the Vault page, one ZIP of your vault that you keep and read without Xomoni: each part as CSV for spreadsheets and JSON for other tools, `README.txt` with every column, `schema.json` (`xomoni-vault-export@1`) and a page any browser opens, with no script. Choose the parts, the formats and the dates; the replies others wrote to you come only if you tick them. A cell that starts like a formula gets a `'`, so a spreadsheet never runs it. The ZIP is made on your computer and saved in Downloads; *Cancel* saves nothing.

- **Your vault, on xomoni.com** (#426). Beside the Library, *Your vault* shows what the vault in Xomoni holds: each of X's files with how fresh it is and what it holds, the day X made your newest archive and how many imports, read in your browser as counts and dates only, and *Open the vault in Xomoni*. Nothing of it reaches our servers, and the website never imports anything.

### Fixed

- *Ask Xomoni* on Calendar's page opens Xomoni's window where you are. It used to lead to Your journey with the window still closed (#746).
- *Your brand coach* no longer says, for a moment, that it is thinking beside the note that today's questions are used, or beside the answer that just came: the thinking goes in the moment the answer or the note shows (#546).
- On a phone, a note on any page wraps to the screen's width instead of running off its right edge and widening the page, such as on *Your brand coach* and the form for other people's view (#681).
- The share card of /install writes the name as Xomoni's logotype in its headline, as every title does (#613), and `sitemap.xml` lists the services and each service's page, so search engines find them (#681).
- Signing in again after your session ended now always opens the page you were going to. If that page had stayed open while you were signed out, signing in could land you on the dashboard instead (#630).
- On the dashboard, a page you come back to says *Connecting…* until its live feed is back, instead of *Live* while it isn't yet (#593).
- On a phone, Settings and *Your brand tests* no longer show wider than the screen, cut off at the right: the note that sending isn't set up yet (under *Email me when X warns my account*), and the tests' notes, now always wrap, where they could stay on one line and widen the page (#650, #651).
- On a computer, *My brand*'s pages no longer show a second row of their places (*Roadmap*, *Brand book*, *Tests*…) above the page after you follow a link from another page. That row is for phones and small tablets only, where the sidebar isn't shown (#617).
- A link followed from far down a page opens the next page at its top, rather than part way down with its top under the header (#617).
- On a phone, the brand book's start page and *Your brand tests* no longer show wider than the screen while they load: their notes are drawn wrapped from the start, instead of on one line until the page had loaded (#575).
- When X's page named your X account by something other than a handle, such as its `/i/user/<id>` link, Xomoni's dashboard took that as the account's handle: it showed it beside your name, and the account's jobs and daily numbers stopped reaching xomoni.com, which takes handles only (#345). It now keeps the handle X's own profile gave, as the rest of Xomoni already did; a cleanup still stops before acting until X's page names your handle again.


## [0.6.0] - 2026-11-24

New in this version: Watch follows what is said about you, an email when X warns your account (on xomoni.com, if you ask for it), and a much faster Xomoni with a large copy of your account. It also carries a safety fix: two quick changes in Settings could put back the first, so a job could work in hours you had excluded. Update now.

### Changed

- **Faster with a large copy of your account** (#390). With 100,000 posts and 100,000 likes, as a heavy X user has:
  - importing X's archive in the Library takes about a minute and a half instead of four to five: it saves 20,000 posts at a time, so the page counts your copy again ten times rather than a hundred;
  - the Library opens in about a second instead of four or five, and Home's counts and its chart by year in under two seconds instead of five: Xomoni counts your posts the fast way, and no longer reads them one by one for the chart;
  - Cleanup counts what a cleanup would remove in under two seconds instead of four or five, and with your keep rules in under one, and the Library's search reads your posts in large batches, about twice as fast;
  - the Library's search starts once you pause typing, rather than at every key.

  What each page shows and what a cleanup removes are the same as before.

### Added

- **An email when X warns your account, if you ask for it** (#407). Turn on *Email me when X warns my account* in Settings on xomoni.com. When X warns one of your X accounts and Xomoni stops there (Retreat or above on its risk ladder; never for a single rate limit), you get one email: the account's @handle, when Xomoni may go on at the earliest, and to rest the account meanwhile. It holds nothing X showed and nothing you posted, links only to your dashboard, and comes at most once every six hours. Every email has a link that stops it without signing in. It is off until you turn it on, and xomoni.com sends it only once its email key is set up.

- **Reach** (#429), a new page in the menu: how many times X says each of your posts and replies was seen, from X's own numbers, against your usual (the median of your posts of the same kind in the 8 weeks before, once there are 15 of them).
  - Each post shows its views, its share of usual, where the number comes from (*Live*: the views X last showed Xomoni on a page you opened), and a link to it on X. Filter by posts or replies and by what they carry (a link, photos or videos, text only), and sort by date, by reach, or by how far below usual.
  - How your reach spreads, as a chart or a table, and your 10 most and least seen posts.
  - A post read before it was 7 days old is *still growing*: it is shown, but not compared. A post without a number is left out, never guessed.
  - *Comparisons*: your posts with a link against posts without, with photos or videos against text only, and with Premium against the 8 weeks before it. Each says one of five fixed words (*Clearly lower*, *Clearly higher*, *No difference*, *Maybe*, *Not enough data*), each side's size and median, the ratio with its 95% interval, and, under *How this is computed*, what can mislead it. Below 15 posts a side, it says *not enough data* and nothing else. A table gives your usual reach by day of the week and time of day. They show what goes together, never why.
  - The last 30 days are free; 90 days and everything, and the comparisons, are part of Plus, open as a preview until sales start.
  - *X's labels*: each month of X's *Under the hood* report you import, with each label by X's own name, the posts it touched or that it was on the account, and what it means when a public source says so, with that source and the day it was checked. A month without labels says *No labels that month*, never "clean".
  - *Suspected posts*: for a label X applied to n posts in a month, that month's posts furthest below your usual (under half of it, at most three for each post X counts, ten at most), each with why it was picked, under a box that can't be hidden: *This is a guess. X doesn't say which posts got a label.* You can dismiss a guess; nothing leads to a cleanup.

  Reach reads only what Xomoni already keeps: it never searches X or opens a page to measure reach, and nothing leaves your computer.
- **Watch what is said about you** (#391). Watch has two ready searches for the account in your X window: *Mentions of you* (`@handle -from:handle`) and *Replies to you* (`to:handle`).
  - They are off until you turn them on, under *About you* on the Watch page, and each counts as one of the five tabs. Each shows exactly what it searches, and follows your account: sign in to X as another account, and they search that one's.
  - A post from an account made in the last 30 days is marked with its age, such as "account made 6 days ago". The date comes from X's own answer to the search Xomoni already loads, never from a request of its own; where X's answer has no date, there is no badge, never a guess.
  - When a check finds such a post, the tab is marked and Xomoni's toolbar button shows how many you haven't seen yet, even while you are in another tab; opening the tab clears it. No new permission is asked for.

  Watch still only reads, within its read limits, and nothing it finds leaves your computer: not the posts, the handles or the counts, nor to xomoni.com, which sees only your own searches.

### Fixed

- When one of the dashboard's pages failed while drawing, the whole dashboard went blank, the menu and the running job's *Pause* with it (#497). Now only that page says *This page couldn't be shown*: the menu, the job's banner and its *Pause* stay, and the other pages open as usual.
- A status report still on its way to xomoni.com when you signed out of Xomoni, or disconnected this browser, could put the connection back once xomoni.com answered, so this browser could go on reporting job status after you left (#497). Now a report keeps nothing once a sign-out or a disconnect began, nothing is sent while you are signed out, and the dashboard sends one report at a time, however often you switch back to its tab.
- Some parts of the dashboard could stop following what they show, such as the account in the X window, the update notice, xomoni.com's requests and the limits panel (#459). Their live reads now all keep up: each one runs as Dexie needs to follow it, and a check stops the pattern coming back.
- **Safety: two quick changes in Settings no longer lose the first** (#427). Each change on the Settings page was saved as the settings the page last drew, with that one field changed. A second change made before the page drew the first, such as *From* then *Until* on a busy computer, put the old value back: the active hours could end up other than the ones chosen, and a job could then work in hours you had excluded. A change from xomoni.com could race one made on the page in the same way. Now each change applies to the settings as stored at that moment, in one step, so both land. This is a safety fix.
- Xomoni's *Connections* panel said *Only job status is sent* even while your daily numbers were sent to xomoni.com too (#450). It now says *Only job status and your daily numbers are sent* while they are on, and job status only while they are off, and so do its map, the sign-out dialogs and Settings. The privacy policy, the landing page, the install guide and xomoni.com's sign-in panel now name the daily numbers, sent only if you turn them on, as the only other thing that reaches xomoni.com. On xomoni.com's dashboard, when your numbers choice can't be read, it no longer shows a switch that says off while they may be on: it says it couldn't tell, with *Try again*.
- On xomoni.com's dashboard, a link naming an X account no job here ran on (an old link, or one from another device) showed that account's page, empty, while the account picker showed nothing (#345). The picker now names that account beside the others.
- A screen reader didn't say when Xomoni's notice that a new version is out appeared on the dashboard (#457). The notice now shows in a polite live region, so it is read out as it appears, once the screen reader has finished what it was saying.
- On Home's card that moves a zip install to its store, a screen reader read the first step, once done, as "Export everything : done", with a pause before the colon (#457). It now reads "Export everything: done".
- The Library's *Export JSON* now saves what the search shows (#440). With a search, it saved every item of the chosen kind and status, not only the ones the search found. It now saves the list as shown, every page of it, and is off when the search finds nothing.
- After *Not now* on the risks, the Library said "A read from X is under way" about a read that was waiting, Ready, for you to start it (#441). It now says the read is ready but hasn't started, and offers *Start the read* and *Cancel the read*. A paused read, or one stopped for safety, is called that too.
- The Library's *Read one part* stayed on while a read was Ready or paused, so a second read could be queued beside it (#442). Xomoni already ran one job at a time, each at the same pace and within the same limits and risk ladder, so the second read could only wait its turn. Now an account has one read at a time: *Read one part* is off, and says why, until the read finishes or you cancel it, and Xomoni refuses a second read from another dashboard tab too.
- On xomoni.com on a phone, turning the phone on its side with the header's *Menu* open, or widening the window to 768 px or more, left the menu floating over the logo at the top left, beside the header's own links (#345). The menu now closes once the header has room for its links.
- On xomoni.com, a person sent to create an account from /welcome or /connect who had one after all, and pressed *Already have an account? Sign in*, landed on the dashboard once signed in instead of the page that sent them (#345). The links between the sign-up and sign-in pages now keep where the person was going, both ways, so they come back to /welcome, where Xomoni signs in with them.
- On xomoni.com's Engagement, the engagement rate over time was rounded to whole numbers in its tooltip, its table and its axis, so a day at 1.1 and one at 1.4 both read 1 (#345). It now keeps its decimal, as a percentage, like the figure above it. In the charts' tables, a long period's weeks were headed *Day*, and a gain in followers had no +; they now read *Week of* and +4.
- A long table in the dashboard's charts (*Show as table*) couldn't be scrolled from the keyboard, a serious accessibility fault (#345). Its box now takes the focus, named for its chart, so the arrow keys scroll it.
- On xomoni.com's dashboard, picking an X account and then a period quickly kept only the period: the account went back to *All accounts* (#452). Each pick was built from what the page last showed, and the address changed only once the server answered, so a second pick before that put the first one back. Cleanup's answers, kept in the same address, raced the pickers the same way. Now each pick and each answer changes the address at once, from the address as it is, so all of them land, and none asks the server for anything.
- *Show my numbers on xomoni.com* turned itself off for a moment while the choice was stored, on xomoni.com and in Xomoni's Settings, so someone using the keyboard lost their place after each press: the focus fell back to the top of the page (#345). The switch now stays usable, says it is busy, and takes the next press once the choice is stored.
- On xomoni.com, Watch showed the two tabs a new Xomoni keeps before a search is typed in them as two blank searches, each *Not looked yet* and *Nothing found yet*, and never said *No searches yet* (#345). It now leaves out a tab with no search, so a new Xomoni's Watch says *No searches yet.*, and only real searches show.

## [0.5.3] - 2026-11-23

A security release: a Library read (*Complete my copy*, *Read one part*, a date range) passed over X's rate limit instead of stopping on the risk ladder, and a keep word with &, < or > kept nothing from an unlike or an undo-repost. Update now.

### Fixed

- **Safety: a read now stops at X's rate limit, as a cleanup does** (#392). When X refused a page of a read with its rate limit (a 429), the read passed the page over. A read of several pages, such as *Complete my copy*, a full history or a date range, went on to its next pages. The risk ladder never heard of X's warning, so X's second rate limit within an hour didn't stop Xomoni for 6 hours, and the read ended *Completed*, with *Healthy: no warnings from X*. A post page X refused while Xomoni checked an earlier delete counted that delete as done, and a scroll X refused counted as the end of the page. Now each of these puts X's warning on the risk ladder and waits for X's reset. The read then loads the same page again, up to 3 times, and pauses after that; the check waits for the next page. This is a safety fix.
- In the dashboard's sidebar, your @handle under your name, and the arrows beside it, were too faint to read while the pointer was over the account button or its panel was open, in dark mode (3.5:1 and 3.7:1), and while the panel was open from the keyboard in light mode (4.4:1), below WCAG AA (#389). They now take the grey Fluent gives a hovered or open control, at 4.5:1 or more.
- **Safety: a keep word with &, < or > now keeps the posts and likes that have it** (#370). X sends a post's text HTML-escaped, in its answers and in your archive: "R&D <3" arrives as `R&amp;D &lt;3`. Xomoni matched keep words against that text, so a word such as "R&D", "Q&A" or "<3" kept nothing. Cleanup's preview, its count and the job then listed posts you asked to keep, and a job could unlike a like or undo a repost the word should have kept. A delete was still refused: right before deleting, Xomoni reads the post's text on X's page, which X shows decoded, and skips a post with a keep word. Now Xomoni decodes X's text once, where it reads it, so the Library, the preview and the backup show it as X does, and keep words match both forms, so what Xomoni stored before this fix is kept too. This is a safety fix.
- On a Xomoni installed from the zip, choosing or forgetting Xomoni's folder in *Settings › Updates* left the notice that a new version is out offering *Set up one-click updates* until the page was reloaded (#345). The notice and Settings now follow the folder at once, in every dashboard tab, so *Update now* shows as soon as the folder is chosen. One-click updates start once the release key is set up.
- On xomoni.com, a job could go on showing its old state (#345). This happened to a job you cancelled in Xomoni while it was paused or not yet started, which stayed paused or ready there. It also happened to a job that was running when Xomoni was closed: Xomoni pauses it when it opens again, and the website kept showing it running. Xomoni sends xomoni.com only the jobs that changed since its last report, and neither change marked the job as changed. Now both do, so the website shows the job cancelled or paused within seconds.
- In dark mode, a primary button's white text while the pointer is over it was 4.4:1 on Xomoni's blue, below WCAG AA, in Xomoni's dashboard and on xomoni.com (#345). Hovered, the button now takes the same deeper blue as light mode's buttons, so its text meets 4.5:1, as at rest, pressed and selected.
- When you picked a single reply on xomoni.com's Comments page and sent it to Xomoni, Cleanup said *1 replies you picked. Only these are removed* (#345). It now says *1 reply you picked. Only that one is removed*, and the same for one post, repost or like.
- In *Settings*, a screen reader read the theme's first choice, *System*, as "Theme Light Dark" (#345). The three choices sat inside the theme's label, which lent them its whole text. Now they are a group named *Theme*, and each is read by its own name: System, Light or Dark.
- When the Library refused an X archive (another account's, a ZIP that isn't X's archive, a file missing or damaged), the reason showed under the drop zone but a screen reader didn't say it (#345). It is now an alert, read out at once, as a refused move file's already was.
- On xomoni.com, closing the dialog that says why Xomoni can't act from the page (not installed, on a phone, signed in elsewhere, or a job in another browser), with Escape or *Close*, left the keyboard focus nowhere, so someone using the keyboard started again from the top of the page (#345). The focus now goes back to the button that opened it.

## [0.5.2] - 2026-11-22

A security release: every version since 0.2.0 could miss X's notice of a limited or suspended account at the start of a job, and send requests to X before reading it. Update now.

### Fixed

- **Safety: a job could miss X's notice that your account is limited or suspended, and go on** (#375). When a job started while the X window showed that notice, Xomoni could read X's page before X had drawn it, so it saw no notice. The job then went on at its pace: it loaded your profile or a search, which makes X's page ask X for your posts, and waited for its first delete. Now Xomoni reads the X window's page only once X has drawn it, so the notice stops the job before anything else reaches X. It also reads each page again once its posts show, so a notice that comes with them stops the job before it scrolls or removes anything. This is a safety fix: every release since 0.2.0, 0.5.1 included, had the gap.
- **Safety: a job now reads X's Home first, even when the X window is on another page** (#377). X shows some notices, such as a limited or suspended account's, on Home only. A job started while the X window showed another page, such as your profile, read only that page, so it could go on past a notice it never saw. Now the first thing each job does is load Home in the X window and read it once X has drawn it, before it loads anything else. Loading Home is a page load like any other: it waits for Xomoni's pace and counts against its limits, at one fifth of X's. Opening the X window counts too, as the page load it is. While a cleanup waits for that first page, its card already says how many posts remain. This is a safety fix.

## [0.5.1] - 2026-11-21

0.5.0 was tagged but never published (#354): a pacing defect found after it was built (#369) is fixed here, so 0.5.1 is the first release with everything below.

### Added

- **Send to my computer, on a phone** (#243). Xomoni installs only on a computer, so on a phone the home page's *Get the extension* (or the store's button, once a store lists Xomoni) becomes *Send to my computer*, and /install offers it beside the note that Xomoni runs on a computer.
  - It opens the phone's share sheet with xomoni.com/install; without one it copies the link; where neither works, it offers an email to yourself with the link in it.
  - The link goes as it is: nothing is added to it, nothing is sent to Xomoni's servers, and nothing is counted or stored.
  - Xomoni's dialog on a phone (#251) does the same with the page you are on, and now offers the email too.
  - On a phone, the home page shows the top of Xomoni's Home, large enough to read, instead of the whole dashboard shrunk to the phone's width.
  - On a computer, nothing changes: the buttons lead to /install, or to the store once a store lists Xomoni (#304).
- **Two-step verification on xomoni.com** (#173). Turn it on in *Account › Two-step verification* with an authenticator app, such as 1Password, Google Authenticator or Microsoft Authenticator: scan the QR code, or type its key, then enter the app's first code.
  - Signing in with your password or Google then asks for a 6-digit code from the app before any private page opens.
  - The website's server and the database both check it, so your password alone, or a copy of your session, reads and changes nothing, through the website or the API. Removing an app, adding another, or changing your email or password needs a code in that session too.
  - Changing your password asks for a code with it, and so does a password reset by email: your inbox alone can't choose a new password.
  - Add a second app on another device as a backup. Lost them all? Write to privacy@xomoni.com from your account's address: after checking it's you, we remove them within a few days, telling that address meanwhile.
  - Every app added or removed is emailed to you ([ADR-0036](docs/adr/0036-two-step-verification-with-an-authenticator-app.md)).
- **xomoni.com finds Xomoni by its fixed id** (#302). Once Xomoni is in the Chrome Web Store and Edge Add-ons, xomoni.com looks for it at the stores' ids. The install checklist, the one sign-in and every page that reads from Xomoni then work as soon as it is installed, without Xomoni opening xomoni.com first.
  - A Xomoni that opened xomoni.com itself is still asked first, so a zip install keeps working, even beside a store copy.
  - Nothing changes until the stores' ids are written; that is a one-line change ([ADR-0025](docs/adr/0025-one-sign-in-for-the-website-and-the-extension.md)).
  - A later release carries the store's key in the extension, so a zip install shares the Chrome Web Store's id. That changes the id once: export your data from 0.5.0 first, then import it ([ADR-0024](docs/adr/0024-connect-a-browser-with-one-click.md), [ADR-0032](docs/adr/0032-move-data-between-xomoni-versions.md)). How to take the key: [docs/RELEASING.md](docs/RELEASING.md#the-fixed-id-the-chrome-web-stores-key-302).
- **Update Xomoni in one click** (#305), for Xomoni installed from the zip, which Chrome never updates by itself.
  - When a new version is out, *Set up one-click updates* asks once for the folder you loaded Xomoni from, and Chrome asks to let Xomoni change it. *Settings › Updates* does the same at any time.
  - Then *Update now* downloads the new version from Xomoni's GitHub releases, checks its signature and every file, writes it into that folder and restarts Xomoni. Your data stays.
  - Nothing is written before every check passes, never while a job runs, and a write that fails puts the old files back. If putting them back fails too, *Put back* restores them later, and no other update starts until it has. The activity log says what was installed.
  - A new version that asks for more access, or a newer browser, isn't installed in one click: download it and load it by hand, where Chrome shows what it asks for.
  - It needs Chrome 137 or later. Older browsers keep the download link.
  - Releases are signed with a key only the release workflow holds, beside the zips as `.sig` files, once the maintainer has set the key up; until then they go out unsigned and Xomoni updates by hand ([ADR-0033](docs/adr/0033-one-click-updates-for-the-zip-install.md), [releasing](docs/RELEASING.md#signing-key)).
  - The store build (`npm run build:store`) has no updater: a store updates Xomoni itself.
- **Ready for the stores: one button on xomoni.com/install** (#304, [ADR-0034](docs/adr/0034-distribution-through-the-browsers-stores.md)). Nothing changes until the Chrome Web Store or Edge Add-ons lists Xomoni; then:
  - /install shows one button for your browser: *Add to Chrome* in Chrome, Brave and other Chromium browsers, *Get it for Edge* in Edge (or the Chrome Web Store, saying Edge can install from it). No developer mode, and it updates itself. Firefox, Safari and phones are told they can't run Xomoni, as before.
  - The zip's download and the step-by-step guide stay, complete, under *Advanced: install from a zip* (xomoni.com/install#install-from-a-zip).
  - The home page's *Get the extension* buttons become the same store button on a computer (a phone gets *Send to my computer*, #243), and the line under the first names the store instead of saying it is coming.
  - *How do I move from the zip to the store?* joins the install questions (xomoni.com/install#move-to-store).
  - In Xomoni installed from the zip, Home shows the four steps to the store's Xomoni: *Export everything*, remove this copy, install from the store, import the file. Xomoni never removes anything itself, and your data moves only in the file you save. *Not now* hides it for good.
  - The store addresses are set in one place in each app, checked to be the store's own pages and kept equal by a test. Installs are counted only by the stores; nothing is tracked.
- **Short illustrations for the install steps** (#299). Adding Xomoni from the zip now shows, under the step's own words, how it looks in your browser: the extensions page with *Developer mode* turned on where your browser keeps it (at the top right in Chrome and Brave, in the panel on the left in Edge) and *Load unpacked* appearing, and the xomoni-extension folder dragged onto the page. *Follow it here* shows pinning Xomoni from the puzzle icon (the pin, or the eye in Edge), and says how in words.
  - They are drawings, labelled *Illustration*, not screenshots: drawn in the page's own colors, light or dark, in a window like your computer's, with no browser's logo. Each loops every few seconds, with *Pause* and *Play*.
  - Each says in words what it shows. With *Reduce motion* turned on in your system, each is one still picture.
- **An easier install page** (#299).
  - *Where you are* is now a card at the top of xomoni.com/install. It looks for Xomoni every few seconds and ticks as soon as Xomoni opens xomoni.com in this browser.
  - The steps follow your browser and computer: Chrome, Edge or Brave, on a Mac or Windows. The extensions page's address comes with a *Copy* button, since web pages can't link to it, and unzipping is explained for your system.
  - Adding Xomoni: drag the unzipped folder onto the extensions page, or use *Load unpacked* if that doesn't work. Both need *Developer mode*.
  - One step at a time, with a progress bar, or all steps at once. The guide moves on to unzipping when the download starts, and to the last step when Xomoni shows up.
  - On a phone, the page says Xomoni runs on a computer and offers nothing to install.
  - Once Xomoni is installed, /welcome says how to pin it to the toolbar.
- **Install help** (#306), at the end of xomoni.com/install: short answers to what goes wrong when installing from the zip, each with its own link, such as xomoni.com/install#developer-mode.
  - Where *Developer mode* is in Chrome, Edge and Brave; which folder to add (the one that holds `manifest.json`, unzipped first); why Xomoni disappeared or is turned off (its folder was moved or deleted); the browser's warning about developer mode; how to update today, and that one-click updates and the stores are coming; why xomoni.com doesn't see Xomoni yet; Firefox, Safari and phones; where your data is, and exporting it before removing Xomoni; where to ask.
  - The steps link to the answers they need under *Trouble?*, and the guide stays on your step. Your browser's line, or your phone, is marked.
  - *How do I update Xomoni?* replaces the short update note at the end of the page.

- **Move your data to a new Xomoni** (#300). A Xomoni with another id, such as the coming Chrome Web Store version, starts empty, because Chrome keeps each extension's data apart.
  - In the Xomoni you're leaving, *Settings › Move your data › Export everything* saves one file in Downloads. It holds your accounts, posts, replies, reposts and likes, jobs, the activity log, daily numbers, replies to you, settings and Watch, plus what keeps Xomoni within X's limits and the risk ladder's warnings.
  - In the new one, *Import from a file* checks the whole file first and shows what it holds. A file that was changed or damaged, is too large, or comes from another version is refused, and nothing is imported.
  - The import adds to what is there: the newer copy of each item wins and nothing is deleted. Jobs that hadn't finished arrive ended, and nothing starts on X. It waits while a job runs, and the activity log says what came in.
  - A new install offers *Coming from another Xomoni? Import your data* until you say *Not now*.
  - The file stays on your computer: Xomoni never sends it anywhere. It never holds your xomoni.com connection; sign in again with one click ([ADR-0032](docs/adr/0032-move-data-between-xomoni-versions.md)).
  - The copy offered before removing an account's data is the same kind of file, so it can be imported again.

- **A welcome page and a checklist that ticks itself** (#244). Xomoni now opens xomoni.com/welcome when it is installed. Three steps, ticked from what the page sees: Xomoni installed in this browser, signed in to xomoni.com, and Xomoni signed in with you. The same checklist is on the install guide and an empty dashboard. *Continue without an account* closes the tab. Opening /welcome on install needs the next Xomoni release.
- **Signing up keeps where you were going** (#244): create an account from a page that asked you to, such as connecting Xomoni, and the confirmation email brings you back to it instead of the dashboard.
- **xomoni.com on a phone has a menu** (#242): *How it works*, *Safety*, *Privacy*, *Install* and *GitHub*, one tap away, and it works with the keyboard. On a computer, *Install* is always in the header.
- **A full footer**: Install, What's new, Risks, Privacy, Terms, Security, Support and GitHub.

- **A weekly email of your numbers, if you ask for it** (#257).
  - Turn it on in Reports, while your daily numbers are on. Every Monday morning, last week's numbers come against the week before: counts only.
  - Every email has a link that stops it without signing in, and your mail app's own *Unsubscribe* button works too. Turning your daily numbers off stops it as well.
  - The database sends it, through Resend, with a key the website never sees ([ADR-0031](docs/adr/0031-weekly-email-of-the-daily-numbers.md)). The privacy policy says so.

- **Reports on xomoni.com** (#257), from your daily numbers and your jobs.
  - Weekly, monthly and the year in review: each number against the period before, then each day (or each month for a year).
  - Cleanup: what Xomoni removed in the period, by kind and job by job, even without daily numbers.
  - Your own: pick the numbers, for the account and period picked above.
  - *Download CSV* makes the file in your browser. *Save as PDF* opens your browser's print window, which leaves the menus and buttons off the page.
  - Received counts are marked as estimates. A cell a spreadsheet would run as a formula is written as text.

- **Comments on xomoni.com** (#256), in the browser where Xomoni runs. Needs Xomoni 0.5.0 or newer.
  - *Your replies:* find your replies by date, at most a number of likes, who you replied to and words, with or without your own threads.
  - See who you reply to most, and pick someone to see only your replies to them.
  - Pick replies and press *Review and remove in Xomoni*: Xomoni opens its Cleanup page with only those, and removes nothing until you confirm there.
  - Xomoni now keeps who each reply answers, from X and from your archive.
  - *Replies to you:* how many replies you got each day, who replies most, and each reply with *Open on X*, where you can hide it.
  - Xomoni keeps the replies to your posts that X shows it, on your computer only, for 90 days and at most 5,000 per account. It never hides, blocks or reports anyone ([ADR-0030](docs/adr/0030-replies-to-you-kept-on-the-computer.md)).

### Changed

- **xomoni.com tells Xomoni as a digital footprint manager** (#313). The site is now titled *Xomoni — Digital footprint manager*, with a matching description for search and link previews.
  - The home page opens with *Manage your digital footprint, starting with X.* and one line about risk near the top: X's rules forbid automating its website, and Xomoni keeps that risk low but can't remove it, with *Read the risks* one click away.
  - *What it does*: the five things Xomoni does in every place it covers (discover, understand, clean up, protect, shape), each with what it is on X today.
  - *Where it works*: X today, your email next, then the other places you are present. Email isn't available yet, and nothing beyond X has a date.
  - *How it works on X* now holds the extension and xomoni.com too: the extension does the work, and the website shows your account and plans a cleanup but can't start or approve a deletion.
  - *Principles and safety*: six principles that hold everywhere, what Xomoni always and never does on X, and the default pace as one row of figures.
  - The questions add what a digital footprint manager is, which places Xomoni works in, and why not X's API or a script; the risk answer now matches the Risks page.
- **The privacy policy** (xomoni.com/privacy) now describes Xomoni as it works today:
  - connecting a browser in one click, not only with a typed code;
  - what xomoni.com shows from the extension in the same browser, which never passes through Xomoni's servers;
  - the replies to you kept on your computer (90 days, 5,000 per X account), and that the file *Export everything* saves is never uploaded.
- **A new icon: Xomoni's own mark** (#322, [ADR-0035](docs/adr/0035-xomoni-has-its-own-mark.md)). The old one, a white X on a dark square, looked like X's logo.
  - The new mark is two shoe prints walking up a tile of Xomoni's blue: the newer one white, the older one fading. It shows a footprint being tidied.
  - It is in the toolbar, the dashboard and the store images, and on xomoni.com: the favicon, the Apple touch icon, the header, the emails and the home page's screenshots.
  - It is still drawn in code, and a test checks that every copy matches the drawing.
- **The connection map names X in words.** The X account shows as a person icon labeled *X account*, instead of the 𝕏 glyph on a dark disc.
- The README's logo shows again: its image path was wrong.
- **The README lists everything Xomoni does** (#337). Its feature list, in English and Persian, now covers what shipped up to now, xomoni.com's dashboard included, and *Project status* names the latest release instead of "early release (v0.1)". Both are written from one list of features, checked on every pull request, so they can't fall behind again.

### Fixed

- Text that was hard to read now meets WCAG AA contrast, in Xomoni's dashboard and on xomoni.com (#342). In light mode, muted text and the blue of buttons and blue text are a shade deeper; in dark mode, muted text is a shade lighter.
- Links in the text of xomoni.com's privacy policy, terms and risks pages are underlined, so they stand out without relying on color (#342).
- The account button at the bottom of Xomoni's sidebar is named by the words it shows, so voice control can press it by saying them, and screen readers say it opens a panel (#342). On xomoni.com, the account menu's name includes the initials its picture shows, for the same reason.
- Screen readers didn't read out Xomoni's messages, such as *Couldn’t finish signing out*, while a dialog was open, nor one that came as it closed (#352). A dialog hides the rest of the page from them, and the messages were part of it. They now sit outside what a dialog hides, so they are read out at once.
- After you imported your data from the offer on a new install (*Coming from another Xomoni?*), only a message that faded after a few seconds said it worked: Xomoni went straight to Home, and the import's *Your data is here* summary never showed (#357). Home now shows it until you dismiss it, and so does *Settings › Move your data*.
- In light mode, the text of a quiet button while the pointer is over it, or while it is selected, is the same deeper blue as other blue text, so it meets WCAG AA contrast too, in Xomoni's dashboard and on xomoni.com (#345). It was 4.3:1, as on *Choose what to keep* in Cleanup.
- In Cleanup, a post pasted twice under *Always keep these posts*, such as once as its link and once as its id, counted as two: the exceptions said *Keeps 2 chosen posts.* for one post (#367). Each post now counts once. The same posts were kept either way.
- A cleanup could load the person's profile while X said a fifth of its window for profile lookups was already used, going past one fifth of that limit (ADR-0012, #345). Every profile page, its Likes tab included, asks X for the profile before its timeline, and Xomoni kept to one fifth of the timeline's window only. It now waits for X's reset on either, as *Settings › Today’s use of X’s limits* already said it did, and a page X refuses on the profile counts as X's rate limit, so it is loaded again after the reset.
- Cleanup's *Review* showed Careful's pace and an estimate at that pace, while a new account runs at a quarter of it on its first active day, and slower after X's warnings (#345). It now shows the pace a run will use, as the job's card does, and why it is slower for now: on a new account, 320–480 s and 240 deletes a day instead of 80–120 s and 960.
- After signing out of Xomoni, its dashboard stayed hidden from screen readers until the tab was reloaded, the success message included (#315). The page is readable again as soon as the dialog closes, in Xomoni and on xomoni.com.
- Cleanup on xomoni.com says that X began in 2006 when a date is earlier, instead of asking Xomoni for a plan it refuses.
- Audience on xomoni.com, over *All time*, says your followers changed by so many *over all time*, not *in the all time* (#341).

## [0.4.0] - 2026-11-20

Install this version to use the Library, Watch, Account health, Settings and Cleanup places on xomoni.com. Xomoni 0.3.0 can’t answer them, and the site says so.

### Added

- **Plan a cleanup on xomoni.com, start it in Xomoni** (#235).
  - The same three questions as Xomoni: what to remove, how old, and what to keep.
  - In the browser where Xomoni runs, how many items the plan matches in Xomoni's copy, and how many days it takes at the current pace.
  - *Review and start in Xomoni* opens Xomoni's Cleanup page with the plan filled in. Nothing starts until you confirm there.
  - The plan is kept in the page's address, so *Send to my computer* on a phone carries it to your computer.
  - Changing the account or period no longer drops a place's own choices from the address.

- **Settings on xomoni.com** (#234), in the browser where Xomoni runs.
  - See Xomoni's pace with each action's caps, and set custom pacing back to Careful.
  - Change active hours, the failures in a row before a job pauses, notifications and *Keep going while away*.
  - Edit the active account's Watch searches.
  - Xomoni applies its own rules to every change, so nothing goes faster than Careful or above a fifth of X's limits. It writes the change to its activity log, and a running job keeps its settings until it is paused and resumed ([ADR-0029](docs/adr/0029-xomoni-settings-from-the-website.md)).
  - *Show my numbers on xomoni.com* is here too, on any device.

- **Your Library, Watch and account health on xomoni.com** (#233), in the browser where Xomoni runs.
  - The Library: your posts, replies, reposts and likes, newest first, with each kind's count, a search, 100 at a time, and *Open on X*.
  - Account health: each X account's level and why, its pace, and when a hold ends.
  - Watch: each search, when it last looked and what it found.
  - The site reads them from Xomoni in this browser and keeps them only while the page is open: nothing reaches our servers ([ADR-0028](docs/adr/0028-xomoni-data-on-the-website-in-the-same-browser.md)). On a phone or another computer, each place says where its data lives.

- **Engagement on xomoni.com** (#255), from your daily numbers.
  - Likes, replies, reposts and quotes, views and the engagement rate, each against the period before.
  - What your posts received each day by type, views, and the rate over time.
  - How many of your posts Xomoni saw had at least one like.
  - Marked as estimates, with how many sightings they rest on; your most-liked replies stay in Xomoni.

- **Content on xomoni.com** (#254), from your daily numbers.
  - Posts, replies, reposts and quotes published, each against the period before.
  - What you published each day (or week) by type, stacked, with a legend and a table view.
  - The weekday you publish most.
  - Your best hour, top posts, posts no one engaged with and the age of what is still online stay in Xomoni, with your posts.

- **Audience on xomoni.com** (#253), from your daily numbers.
  - Followers, gained, lost and the best and worst days, and followers per account you follow.
  - Followers and following over time, and what you gained or lost each day, losses below the line.
  - Milestones reached, and how many to the next.
  - Who followed or unfollowed you is found in Xomoni, by comparing two of your X archives; the names stay on your computer.

- **Overview shows your numbers** (#252), once you turn them on.
  - Followers, posts, likes and replies received, and the engagement rate, each against the period before.
  - Followers over time, and what you published each day (or week, over a long period).
  - Each chart answers on hover and by keyboard, and has a table view.
  - What was received is marked as an estimate, with how many of your posts Xomoni saw.

## [0.3.0] - 2026-11-20

### Security

- **xomoni.com runs Next.js 16.4.6** (from 16.4.3). It carries the fixes for four advisories in Next.js's `use cache`: cross-tenant and cross-user cache disclosure, a cache leak across root parameters, and cache poisoning of shared fallback shells ([GHSA-mfr8-8qww-v76h](https://github.com/vercel/next.js/security/advisories/GHSA-mfr8-8qww-v76h), [GHSA-vc7v-qv4w-wrv8](https://github.com/vercel/next.js/security/advisories/GHSA-vc7v-qv4w-wrv8), [GHSA-vvgp-ww4w-46vf](https://github.com/vercel/next.js/security/advisories/GHSA-vvgp-ww4w-46vf), [GHSA-rhh4-g77r-r9qj](https://github.com/vercel/next.js/security/advisories/GHSA-rhh4-g77r-r9qj)).

### Added

- **Show my numbers on xomoni.com** (#250, ADR-0026): a switch in the extension's xomoni.com card and on the dashboard's Overview, off until you turn it on.
  - While it is on, Xomoni sends each day's counts with its reports: up to 400 days back the first time, then the days since.
  - Turning it off, in either place, deletes every day already sent.
  - The privacy policy and the landing page's *Synced when you sign in* list say so.

- **The database side of daily numbers on xomoni.com** (#250, ADR-0026). Off until the person turns them on; then a connected browser can store one row of counts per X account per day, and nothing else: no text, no ids, only whole numbers from 0 to 10⁹, for the last 400 days. Turning them off deletes every row already sent.

- **Daily numbers in the extension** (#249, ADR-0026), kept in this browser.
  - One row per X account per day: followers, following, posts and likes from the profile X showed that day.
  - What your posts and replies received that day, from the rise Xomoni saw in their likes, replies, reposts, quotes and views, with how many posts it saw (an estimate).
  - What you published and what Xomoni removed each day, from the Library and the activity log.
  - Nothing new is asked of X: only pages X already showed count. A day without an X page has no row.

- **Xomoni's actions on xomoni.com** (#251, ADR-0027).
  - Job cards have *Pause*, *Cancel* and *Resume*, and places whose lists live in Xomoni have *Open in Xomoni*. They go to Xomoni in the same browser, for jobs of this browser.
  - When Xomoni can't act from here, one dialog says why: *You haven't installed Xomoni yet* (with the install steps), *Xomoni runs on a computer* (with *Send to my computer*), or *Sign in to Xomoni in this browser*.
- **The extension hears xomoni.com's actions** in the same browser (#251, ADR-0027).
  - Pause and cancel a job: they apply at once, in the tab that runs it, and the log says xomoni.com asked.
  - Resume asks you in Xomoni first: nothing runs on X until you choose *Resume* there.
  - Open one of Xomoni's pages.
  - Only for the xomoni.com account this browser is connected to; anything else is refused.

- **The dashboard's places on xomoni.com** (#245, the first step of the full dashboard, #248).
  - Every place has its own address: Overview, Audience, Content, Engagement, Reports, Library, Comments, Cleanup, Watch, Activity, Account health, Browsers and Settings.
  - A sidebar on a computer, and a bottom bar with *More* on a phone.
  - An account and period picker on every page, kept in the address.
  - Without a connected browser, Overview stays in view with one slim bar, instead of a full-page *Connect your browser*.
  - Overview shows *Needs you*, risk, what Xomoni removed in the period, and the recent jobs.
  - Places not built yet say what they will show and where their data will come from.

- **One sign-in for xomoni.com and the extension** in the same browser (#232, ADR-0025).
  - Sign in on xomoni.com, and Xomoni signs in by itself. No code, no extra click.
  - Press *Sign in to xomoni.com* in Xomoni and sign in once there; both are signed in.
  - Sign out on either side, and the other signs out too. On xomoni.com, the extension's job pauses and its X window closes. In Xomoni, xomoni.com signs out the next time its page is shown.
  - Signing in with another account on the website switches Xomoni to it.
  - The dashboard marks *This browser*.
  - An account stays optional: Xomoni without one is never signed out by the website.

- **Sign out of Xomoni** in the extension (#226, ADR-0023). It sits at the foot of the account menu and opens a dialog that names the account and says what will happen:
  - the running job pauses, and continues after signing in again;
  - this browser disconnects from xomoni.com;
  - the X window Xomoni opened closes;
  - nothing more is recorded from X.
- Two choices in the dialog:
  - remove the account's data from this browser, with a copy to download first; X's limits still hold;
  - also sign out of X, on X's own page.
- A signed-out page. Signing in again takes *Continue as @handle*, so an X session left open doesn't sign you straight back in.

- **Connect a browser to xomoni.com with one click** (#228, ADR-0024). In Xomoni, press *Connect to xomoni.com* (Settings) or *Connect this browser* (account menu). xomoni.com opens: sign in if needed, then press *Connect this browser* on the page that names your account. No code to copy or type.
  - The website hands the one-time code to the extension that asked, and only that one.
  - The extension accepts it only from xomoni.com, with a nonce it made in the last 15 minutes, once.
  - A typed code still works, folded under *Use a one-time code instead*.

### Changed

- **A UX pass on xomoni.com** (#239):
  - The landing page states the real default pace: 80–120 s between deletes, at most 40 an hour and 960 a day. It said 6–12 s and 150 an hour. A test now ties it to the extension's Careful preset.
  - The landing page's screenshot is today's Home, in light and dark.
  - The landing page describes one sign-in instead of a one-time code.
  - Job cards use the extension's numbers and words: removed, skipped, failed and remaining, with the percentage next to the bar.
  - The dashboard no longer repeats the header's *Account* and *Sign out*.
  - The header's avatar and the dashboard's show the same initials.
- **A UX pass on the extension's dashboard** (#240):
  - Library: once X's archive is imported, its card says so in one line and offers *Get a newer archive*, instead of the four steps and a primary button. The browse table's last column stays inside the card.
  - Settings: both pacing folds sit inside the pacing card and look like every other fold. Cards are as tall as their content. *Always on* is in plain words, without HTTP codes. *Test* is now a *Send a test* button.
  - Watch: *Save* lines up with the phrase field, and a disabled *Start watching* says why.
  - Home: the counters show a dash, not 0, while your copy is counted. *Recent activity* shows each post's text.

- In Xomoni, *Connect to xomoni.com* and *Connect this browser* are now *Sign in to xomoni.com*, and *Disconnect* is *Sign out of xomoni.com*. The signed-out page offers it first (#232).
- On xomoni.com/connect, a signed-in person no longer presses *Connect this browser*: Xomoni signs in at once (#232).

- The manifest lets xomoni.com's pages message the extension (`externally_connectable`, no new permission warning). The service worker takes only a one-time code from them (ADR-0024).
- *Disconnect* from xomoni.com asks to confirm. *Sign out of X* moved from the account menu into the sign-out dialog (#226).

### Fixed

- A React warning on every page of xomoni.com, *The result of getServerSnapshot should be cached*, from the one sign-in (#239).

## [0.2.1] - 2026-11-14

Choosing the Xomoni folder works in a Chrome that asks where to save each file, and xomoni.com has an install guide.

### Added

- A connected browser hears that 0.2.0 is out (#151).
- An install guide at xomoni.com/install: download the latest release, load it in Chrome, Edge or Brave, and connect it with a code. The site's install buttons lead there (#44).

### Fixed

- *Choose the Xomoni folder* still did nothing in a Chrome that asks where to save each file (#220). Xomoni opened the folder picker while Chrome's *Save As* dialog for its folder note was still up, and macOS never showed it. Now, while Chrome asks, the card says to press Save there and then the button again; the folder is remembered once the note is saved.

## [0.2.0] - 2026-11-14

The first release since the pilot began. Cleanups now really delete, and keep going while you work in other windows. *Get my archive* asks X for your archive and imports it by itself. The dashboard is simpler: Home says what to do next, the Library shows your copy in one card, and Activity has jobs and the log in one place. xomoni.com and the release pipeline went through a security review.

### Added

- *Get my archive* in the Library gets X's archive for you (#186). Xomoni opens X's archive page in its X window and presses X's own *Request archive*, then *Download archive* once X has made it, and nothing else. If X asks for your password or a code, Xomoni waits while you type it on X's page; it never sees it. While X makes the archive (a day or more), Xomoni looks again by itself and downloads it, and the ZIP is imported from your Downloads folder on whichever page of the dashboard is open. A page Xomoni doesn't recognize stops the job with nothing pressed, and says which button to press yourself.
- Xomoni can find X's archive in your Downloads folder and import it by itself (#187). Choose the folder once, read-only, in the Library. From then on, a ZIP named like X's archive (`twitter-YYYY-MM-DD-….zip`) that lands there is imported while the Library is open, once per file. Only files named like X's archive are opened, and nothing leaves the computer.
- Import X's archive as the ZIP X sends, without unzipping it: drop it on the Inventory page, even straight from Chrome's downloads, or choose it in a picker that opens in Downloads. Only `account.js`, `tweets.js` and `like.js` are read from it; photos, videos and messages never are, so a large archive opens in moments. A damaged or altered ZIP is refused and nothing is imported (#184).
- A browser connected to xomoni.com says when a newer version of the extension is out, and whether it fixes a security problem. A zip install never updates by itself, so this is how you hear about fixes until the Chrome Web Store ships updates (#151).
- xomoni.com/.well-known/security.txt says where to report a vulnerability, and SECURITY.md says what watches the code and who is alerted. CodeQL scans the code and the workflows on every push and pull request (#150).
- Watch: follow up to five phrases or #hashtags in X's search, two tabs to start. Xomoni checks each about once a minute, within its read limits, and shows the 10 newest posts, each linked to X. It only reads; nothing is liked, replied to or posted (ADR-0021).
- Run hidden: press it on the dashboard and share the X tab in Chrome's picker, and a job keeps going with the X window minimized or covered. Only the tab is shared; nothing of it is recorded or sent (ADR-0020).
- Keep going while you're away (on by default): the display stays on while a job runs, and after two minutes without keyboard or mouse a covered X window comes forward so the job continues. A hidden window is waited for up to a day instead of an hour.
- Connect the extension to a xomoni.com account with a one-time code, and follow its jobs live on the dashboard. Only job status is sent (ADR-0018).
- Learn each account's daily view cap from X's refusals, and stop below it (PLAYBOOK A4).
- Half the page loads for accounts not known to be Premium (PLAYBOOK A6).
- Likes and reposts of posts X no longer shows are skipped, not failed (PLAYBOOK E6).
- Export the activity log as CSV or JSON, with a link to each post.
- Archive a date range: read it from X and download it as a page or as JSON.
- Work sessions with rests, varied delays, pop-ups closed or handed to you, and clock-skew correction.

### Changed

- A cleaner, more modern look, in light and dark (#207). Cards have a lighter edge, a soft shadow and more room inside. Page titles are larger, explanations are quieter, and the page you are on is bold in the menu. Only Fluent UI's own tokens are used (ADR-0019).
- Each count says what it counts (#206). Home's counters are *in your copy*: what Xomoni knows is still on X, and what it removed. X's own count, which can be larger, is in the Library with how much of it Xomoni has. Cleanup says *1,222 in your copy* instead of *known*.
- Plain words across the extension (#205). The window Xomoni works in is always *the X window*, never *X worker*, *worker window* or *Xomoni window*. *Inventory* is now *your copy*. Job cards no longer show the engine's phase. Account health reads *Caution: X rate-limited Xomoni in the last hour. Removals checked again on X: 4 confirmed and 1 still to check.*, without a level number. xomoni.com shows a job's phase in words, such as *Searching X*.
- The Activity log reads like a summary (#204). A run of the same action within one job and one day is one line, such as *Deleted 31 posts and replies, 01:01–01:32*, and opens to its entries. Each entry shows the post's text when Xomoni has it. Warnings and errors are never folded away.
- The Library shows your copy in one card (#203). How complete it is and where it came from sit at the top, with X's archive below as the recommended way to complete it. Reading from X is folded under *Other ways*, with a line saying when it last ran. Two cards with two main buttons used to say the same thing.
- Jobs and the Activity log are one page, *Activity*, with two tabs: *Jobs* and *Log* (#202). The menu goes from seven places to six, and links and notifications land on the right tab.
- Overview is now *Home*, and it answers "what now?" first (#201). One status at the top says whether all is well, what is running, or what X needs, with the one button that does something about it (*Resume*, *Open X window*). A new person sees three steps to get started (sign in, get the archive, a first cleanup) until they are done. The counts sit in one row above the chart. *Limits & pacing* moved to Settings, folded under *Today's use of X's limits*.
- When X needs you, it shows at the top of every page, even when no job runs (#200). Being signed out of X, an X check or a locked account each get a banner with *Open X window*, instead of a line cut short at the bottom of the sidebar. The sidebar now names the X window plainly (*X window ready*, *Sign in to X*). A covered window only warns while a job runs, since that is the only time it matters.
- A cleanup takes three choices (#199): what, how old, and the review with *Start*. What to keep is folded under *Exceptions*, with a line saying what is kept, such as *Keeps posts with 50+ likes*. How Xomoni finds the posts moved under *Advanced*, with a line saying what it will do; both ways stay on by default.
- Settings open on the pace most people keep (#198). *Careful* now reads as a few lines, such as *Delete posts & replies: up to 960 a day · 40 an hour*, instead of a table of 35 number fields. The table shows only when you choose *Custom*, and *Pause after this many failures in a row* moved under *Advanced*.
- The archive card in the Library was redesigned after a review of the whole journey (#186). Four steps show where getting the archive stands, and one line says what is happening or what X needs from you, with *Open X window* when X asks for your password. *Get my archive* asks for the Downloads folder in the same click, so the archive comes in by itself, and keeps you in the Library instead of sending you to Jobs; declining the risks dialog no longer leaves a job behind. The time Xomoni looks again respects your active hours, and says it needs Xomoni open. *Look now* appears only once a look is due, and importing a ZIP by hand is folded under *Already have the ZIP?*. The job card shows what X needs from you in full, and the risks text, the Cleanup warning and the README now point to *Get my archive*.

- The Archive and Inventory pages are now one **Library** (#185). *Your copy* shows how much of X's own count Xomoni has, and when each source was last read: recent posts, replies and likes, the full history, and X's archive. *Complete my copy* reads all of them from X in one job. X's archive comes in on the same page, and *Download a copy* saves any dates (all time, the last 12 months, this year or chosen dates) as a page or as JSON. Old links to Archive and Inventory open the Library.
- The account corner of the extension's sidebar opens a **Connections** panel: a map of X, this browser and xomoni.com, with dots flowing along live links and dashes along one waiting for you, then a card for the X account and one for xomoni.com, each with its state and actions. Settings shows the same map. On xomoni.com, pairing is animated the same way and a browser that just connected is highlighted; the header leaves out *Dashboard* on the dashboard. Motion stops when the system asks for less of it (#182).
- xomoni.com's header shows who is signed in on every page, with a menu for the dashboard, the account and *Sign out*; visitors see *Sign in*. The sign-in pages show a placeholder while they load, and say so when JavaScript is off. In the extension, the account at the bottom of the sidebar opens a menu: the X account (its profile, X's own sign-out) and the xomoni.com connection (which account, its dashboard, disconnect or connect) (#180).
- Connecting a browser to xomoni.com now shows which account the code belongs to, its email masked, and sends nothing until you confirm it is yours (#149).
- xomoni.com sends your current password to Supabase with a password change, so it can be checked there too, signs a browser out after 30 days unused instead of 400, and doesn't offer two-factor enrollment until it has a page for it (#148).
- xomoni.com's database exposes nothing unless granted by name, never stores a job's reason, accepts only encrypted connections, and forgets a browser's token after 90 days without a report. Such a browser is asked to connect again (#149).
- The xomoni.com dashboard updates live through broadcasts that only you can receive, on your private channel. The tables are no longer published to Realtime, so nobody else hears of a change, not even of a deletion (#149).
- Releases are built with a read-only token, signed with build provenance and reproducible: anyone can rebuild a tag and compare the checksum ([releasing](docs/RELEASING.md#checking-a-download)). Workflow actions are pinned by commit SHA.
- The extension is locked down: its pages can connect only to Xomoni's own API, it asks for no host permissions, and it doesn't run in incognito (#143).
- xomoni.com enforces Trusted Types, reports policy violations, loads images only from itself and Google's avatar host, keeps its files from being embedded elsewhere (except the email logo), and refuses a sign-out posted from another site (#147).
- The X window opens small (500 × 760) in the bottom-right corner of the screen, as a window without tabs, so it stays out of your way and your own tabs never end up in it. The dashboard can be minimized while a job runs; only the X window needs to be on screen.
- The job card is redesigned with Fluent UI: a progress ring, colored counts, when the job should end, and a bar that fills toward the end of each wait. Xomoni's interfaces move from Tailwind to Fluent UI (ADR-0019).
- The whole extension dashboard is on Fluent UI, in light and dark: a Fluent navigation, toasts and dialogs, tables, inputs, switches and a chart in colors color-blind readers can tell apart. Tailwind is gone from the extension.
- xomoni.com renders Fluent UI with its styles from the server, in the visitor's light or dark mode from the first paint, and shares Xomoni's themes with the extension (`@xomoni/fluent-theme`).
- xomoni.com's home page is redesigned on Fluent UI: a centered hero with the new dashboard in the visitor's light or dark mode, icon cards, the safety rules as lists, a question accordion and a closing call to action. The header, footer, risks, privacy and terms pages follow, and the copy now says how a browser is connected (a one-time code) and what an account stores.
- Sign-in, sign-up, password, account and dashboard pages on xomoni.com are on Fluent UI: Fluent fields with a live password checklist, message bars, skeletons while loading, and job cards like the extension's (a status badge, colored counts, a progress bar). Deleting the account and disconnecting a browser now ask in a dialog. Tailwind and lucide-react are gone from the website, so no Xomoni interface uses Tailwind (ADR-0019).
- Custom pacing can never be faster than Careful.
- A safety stop that arrives as you pause still records its warning and ends the job as stopped for safety.

### Fixed

- *Choose the Xomoni folder* did nothing in a Chrome set to ask where to save each file (#220). Chrome asked where to save Xomoni's folder note, and by the time you pressed Save, the click could no longer open the folder picker. Xomoni now makes the folder only once, and when Chrome asked, it says the folder is ready and to press the button once more. Chrome asks the same for X's archive: press Save, and the Xomoni folder is already chosen.
- X's archive now reaches Xomoni from Downloads (#196). Chrome never lets an extension read the Downloads folder itself, only a folder inside it, so choosing Downloads always failed with *“can't open this folder because it contains system files”*. While Xomoni gets your archive, Chrome now saves X's ZIP in **Downloads › Xomoni**. *Get my archive* makes that folder and opens the picker in Downloads: open **Xomoni** and press **Select**. Any other folder is refused, with the reason. This needs Chrome's *downloads* permission, which Xomoni uses only to choose where X's archive is saved: no other download is moved or recorded.
- The Activity log no longer shows Chrome's own wording when X's page stops answering for a moment. It now says *The X page changed while Xomoni was reading it* or *The X page didn't answer Xomoni* (#196).
- The sign-in page on xomoni.com showed no form in browsers where an extension had made a Trusted Types policy of its own: the site's startup stopped before the form was drawn. It now carries on with the policy it finds (#178).
- A browser connected to xomoni.com stopped reporting once Watch had run: the website doesn't take Watch jobs, and the whole report was refused. Watch jobs now stay in the browser, and reporting carries on (#168).
- The extension trusts only its own messages (#145). The service worker stores only what Xomoni's content script on x.com sends, checked field by field and capped in size. Commands reach X's page only from Xomoni's dashboard. Captures from X's page can't be rewritten by a page script that patches the browser's built-ins, and only requests to x.com are read. Before deleting, Xomoni checks that the post's id, its stored date and the time X shows agree, and that the text on the page has none of the words the rule keeps. A rate-limit reset more than a day ahead no longer parks a job.
- "Delete local data" now deletes everything Xomoni keeps about your posts, including the post ids it sampled to check later and your consents, and disconnects xomoni.com. It keeps only when pages were loaded and the risk ladder's warnings, so X's limits still hold after a wipe. If xomoni.com can't be reached when you disconnect, Xomoni tells you to remove the browser there (#151).
- The xomoni.com token is kept where X's page can't read it, archive files larger than 512 MB are refused with a clear message, and a downloaded archive page can't run scripts (#151).
- A delete now checks that the page shows the post by your own account. Anyone else's post, or one whose author can't be read, is left alone without its menu being opened. Post ids that aren't X ids are dropped from archives and X's responses and never acted on. Such posts count as skipped, not failed.
- A reply or a bio that quoted X's "account suspended" or "temporarily limited" wording could stop a job and raise the risk level. Only X's own banners, alerts and pop-ups count now, and Xomoni reports the notice in its own words.
- The display stayed on after the dashboard was closed in the middle of a job. It is let go when the dashboard closes.
- The X window opened behind the dashboard, where macOS kept it hidden and the job waited until it was brought forward. It now opens in front, and the dashboard says where to keep it: partly on screen, not minimized or fully covered.
- An open redirect after sign-out and Google sign-in.
- No cleanup ever deleted a post. X's menus never closed with Escape, so every cleanup stopped as "X changed its page"; once that was fixed, Xomoni clicked a Delete option X had already replaced, so nothing happened. Escape is now pressed from inside the open menu, and menu options and confirm buttons are looked up right before they are clicked.
- A job stopped as "X changed its page" when its X window was hidden, for example fully covered by another window. It now waits for the window to be on screen and continues by itself, without counting a failure.
- The Cleanup page could start before it knew whether an archive was imported, and treated a cleared date as today.

## [0.1.0] - 2026-10-30

- First public version: cleanup by date with keep rules, archive import, the risk ladder, warm-up, the canary check, sampled checks and the one-fifth rule.
