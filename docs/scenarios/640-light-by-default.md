---
task: 640
title: The website opens light; the person chooses dark
crud: none (a choice of look kept only in this browser's storage: nothing is sent or saved on a server)
---

# The website opens light; the person chooses dark

xomoni.com opens in the light theme whatever the operating system prefers, and the person chooses Light, Dark or System with the theme switch in the footer or under Appearance on the account page ([ADR-0064](../adr/0064-the-website-opens-light-the-person-chooses.md)). The choice is kept in this browser's `localStorage`, and a script in the page's head draws it before the first paint. Every scenario runs in a browser whose system is in dark mode, unless it says otherwise.

## S640-01 · happy

- Given a visitor whose computer is in dark mode, who has never chosen a theme
- When they open /privacy
- Then the page is light
- And Light is chosen in the footer's theme switch
- Test: apps/web/e2e/theme.spec.ts

## S640-02 · happy

- Given a visitor on /privacy
- When they choose Dark in the footer's theme switch
- Then the page turns dark at once, and the choice is kept in this browser
- Test: apps/web/e2e/theme.spec.ts

## S640-03 · happy

- Given a visitor on /terms
- When they choose System
- Then the page is dark, as the system is
- And when the system turns light, the page turns light with it
- Test: apps/web/e2e/theme.spec.ts

## S640-04 · invalid

- Given this browser holds an unknown value for the theme ("neon")
- When the visitor opens /privacy
- Then the page is light, and Light is chosen in the switch
- Test: apps/web/e2e/theme.spec.ts

## S640-05 · invalid

- Given this browser holds "DARK", in capitals
- When the visitor opens /privacy
- Then the page is light: only the exact choices count
- Test: apps/web/e2e/theme.spec.ts

## S640-23 · invalid

- Given this browser holds the choice written as JSON, "dark" in quotes
- When the visitor opens /privacy
- Then the page is light, and Light is chosen in the switch
- Test: apps/web/e2e/theme.spec.ts

## S640-06 · error

- Given a browser whose storage refuses to give back the theme's value
- When the visitor opens /privacy
- Then the page is light, with no error
- And choosing Dark still turns the page dark
- Test: apps/web/e2e/theme.spec.ts

## S640-07 · error

- Given a visitor who chose Dark
- When they open /privacy and the site's scripts fail to load
- Then the page is still dark: the head script drew it before any bundle
- Test: apps/web/e2e/theme.spec.ts

## S640-08 · error

- Given a browser whose storage refuses to save the theme, as a full quota does
- When the visitor chooses Dark on /privacy
- Then the page turns dark, and the switch shows Dark while the page is open
- And after a reload it opens light again, as nothing could be kept
- Test: apps/web/e2e/theme.spec.ts

## S640-09 · error

- Given a visitor who chose System, in a browser that can't say whether its system is dark
- When they open /privacy
- Then the page is light
- Test: apps/web/e2e/theme.spec.ts

## S640-10 · security

- Given a visitor who chose Dark
- When they open /privacy and reload it
- Then the page is dark each time, and the Content-Security-Policy and Trusted Types blocked nothing on the page
- Test: apps/web/e2e/theme.spec.ts

## S640-11 · security

- Given a visitor on /privacy
- When they choose Dark and go on to /terms
- Then no request the browser sends carries the choice, and no cookie holds it
- Test: apps/web/e2e/theme.spec.ts

## S640-12 · security

- Given a visitor who chose Dark in their browser
- When another person, in a browser of their own on a dark system, opens /privacy
- Then that person sees the page light: one browser's choice never reaches another
- Test: apps/web/e2e/theme.spec.ts

## S640-13 · empty

- Given a first visit, with nothing chosen
- When the visitor opens the home page
- Then nothing is written to the browser's storage until they choose
- And the page says its choice is Light
- Test: apps/web/e2e/theme.spec.ts

## S640-14 · empty

- Given a first visit on a dark system
- When /terms opens and none of the site's scripts have run
- Then the first paint is already light
- Test: apps/web/e2e/theme.spec.ts

## S640-15 · cancel

- Given a visitor who chose Dark on /privacy
- When they choose Light again
- Then the page turns light, and stays light after a reload
- Test: apps/web/e2e/theme.spec.ts

## S640-16 · cancel

- Given a visitor who chose System on a dark system
- When they choose Light, and the system then changes its mode
- Then the page stays light: it no longer follows the system
- Test: apps/web/e2e/theme.spec.ts

## S640-17 · a11y

- Given a visitor using only the keyboard on /privacy
- When they reach the switch and press the right arrow twice
- Then the focus and the choice move Light, Dark, System, in one radio group named Theme
- And the page turns dark at Dark
- Test: apps/web/e2e/theme.spec.ts

## S640-18 · a11y

- Given /privacy, light and then dark
- When axe checks the page in each theme
- Then it finds no serious or critical violation in either
- Test: apps/web/e2e/theme.spec.ts

## S640-19 · browser

- Given a visitor on a phone, 390 pixels wide
- When they scroll to the footer of /privacy and choose Dark
- Then the switch is on screen and the page turns dark
- Test: apps/web/e2e/theme.spec.ts

## S640-20 · persistence

- Given a visitor who chose Dark on /privacy
- When they reload, follow the footer to /terms, and open /risks in a second tab
- Then every page is dark, and the second tab's switch shows Dark
- Test: apps/web/e2e/theme.spec.ts

## S640-21 · persistence

- Given a signed-in person who never chose a theme
- When they open their account page
- Then Appearance shows Light chosen, and the page is light
- And when they choose Dark there, the site's other pages are dark too
- Test: apps/web/e2e/theme.spec.ts

## S640-22 · happy

- Given the home page, whose sky is a painting
- When the visitor chooses Dark
- Then the page's theme is dark, and the painting is exactly as it was in light
- Test: apps/web/e2e/theme.spec.ts
