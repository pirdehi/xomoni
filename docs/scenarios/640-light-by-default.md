---
task: 640
title: The website is light; a signed-in person chooses dark
crud: none (a choice of look kept only in this browser's storage, read only while its person is signed in: nothing is sent or saved on a server)
---

# The website is light; a signed-in person chooses dark

xomoni.com is light for anyone not signed in, always, whatever this browser stored and whatever the operating system prefers. Only a signed-in person chooses Light, Dark or System, under Appearance on their account page; the footer has no theme control. The choice holds while they are signed in; when they sign out, or the session ends, the site is light again ([ADR-0065](../adr/0065-the-website-opens-light-the-person-chooses.md)). The choice is kept in this browser's `localStorage`, one key per account, and a script in the page's head draws it before the first paint only while the signed-in marker cookie and Supabase's session cookie are both there. Every scenario runs in a browser whose system is in dark mode, unless it says otherwise.

## S640-01 · happy

- Given a visitor whose computer is in dark mode, who isn't signed in
- When they open /privacy, then the home page
- Then each page is light
- And the footer has no theme control
- Test: apps/web/e2e/theme.spec.ts

## S640-02 · happy

- Given a signed-in person on their account page
- When they choose Dark under Appearance
- Then the page turns dark at once, the choice is kept in this browser under their account
- And the next page they open is dark, with no theme control in its footer
- Test: apps/web/e2e/theme.spec.ts

## S640-03 · happy

- Given a signed-in person on their account page
- When they choose System
- Then the page is dark, as the system is
- And when the system turns light, the page turns light with it
- Test: apps/web/e2e/theme.spec.ts

## S640-04 · security

- Given a browser that holds a stored Dark, for an account and in the old unkeyed form, and even a leftover signed-in marker, but no session
- When a visitor opens /privacy, and /terms before any of the site's scripts run
- Then both pages are light
- Test: apps/web/e2e/theme.spec.ts

## S640-05 · persistence

- Given a signed-in person who chose Dark
- When they reload the page, and open /risks in a second tab whose scripts never load
- Then both are dark from the first paint
- Test: apps/web/e2e/theme.spec.ts

## S640-06 · cancel

- Given a signed-in person who chose Dark
- When they sign out
- Then the page they land on is light, the signed-in marker is gone, and /privacy is light
- And their choice stays stored in this browser, unread while they are out
- And when they sign in again, /privacy is dark again
- Test: apps/web/e2e/theme.spec.ts

## S640-07 · security

- Given a browser with a signed-in marker that names an account with a stored Dark, but no Supabase session
- When /privacy is drawn before any of the site's scripts run
- Then it is light: the marker alone signs no one in
- Test: apps/web/e2e/theme.spec.ts

## S640-08 · security

- Given one person chose Dark on this browser and signed out
- When another person signs in on the same browser
- Then the site is light for them, and Light is chosen under their Appearance
- Test: apps/web/e2e/theme.spec.ts

## S640-09 · invalid

- Given a signed-in person whose stored choice is an unknown value ("neon")
- When they open /privacy, then their account page
- Then the page is light, and Light is chosen in the switch
- Test: apps/web/e2e/theme.spec.ts

## S640-10 · invalid

- Given a signed-in person whose stored choice is "DARK", in capitals, or "dark" written as JSON, in quotes
- When they open /privacy
- Then the page is light: only the exact choices count
- Test: apps/web/e2e/theme.spec.ts

## S640-11 · invalid

- Given a signed-in person whose marker cookie is changed to something that isn't an account id ("../../x")
- When /privacy is drawn before any of the site's scripts run
- Then it is light, and no stored value is read under that marker
- Test: apps/web/e2e/theme.spec.ts

## S640-12 · error

- Given a signed-in person whose browser storage refuses to give back the theme's value
- When they open their account page
- Then the page is light, with no error
- And choosing Dark still turns the page dark
- Test: apps/web/e2e/theme.spec.ts

## S640-13 · error

- Given a signed-in person whose browser refuses to save the choice, as a full or private storage may
- When they choose Dark
- Then the page still turns dark, and Dark stays chosen in the switch
- And after a reload the page is light again
- Test: apps/web/e2e/theme.spec.ts

## S640-14 · error

- Given a signed-in person who chose System, in a browser that can't say whether the system is dark
- When they open /privacy
- Then the page is light, with no error
- Test: apps/web/e2e/theme.spec.ts

## S640-15 · security

- Given the site's Content-Security-Policy and Trusted Types
- When a signed-in person who chose Dark opens /privacy, and reloads it
- Then the head script draws the page dark, and nothing on the page is blocked or reported
- Test: apps/web/e2e/theme.spec.ts

## S640-16 · security

- Given a signed-in person who chooses Dark
- When they go on to /terms
- Then no request carries the choice, and no cookie holds it: it stays in this browser
- Test: apps/web/e2e/theme.spec.ts

## S640-17 · empty

- Given a first visit to the home page
- When it has loaded
- Then nothing about the theme is stored and no signed-in marker is written, and the page says its choice is Light
- Test: apps/web/e2e/theme.spec.ts

## S640-18 · empty

- Given a person who just signed in and has never chosen a theme
- When they open their account page
- Then the page is light, Light is chosen under Appearance, and nothing is stored
- Test: apps/web/e2e/theme.spec.ts

## S640-19 · cancel

- Given a signed-in person who chose Dark
- When they choose Light again
- Then the page turns light, and stays light after a reload
- Test: apps/web/e2e/theme.spec.ts

## S640-20 · cancel

- Given a signed-in person who chose System
- When they choose Light
- Then the page is light, and no longer follows the system's changes
- Test: apps/web/e2e/theme.spec.ts

## S640-21 · a11y

- Given a signed-in person who uses only the keyboard, on their account page
- When they move to the switch named Theme and press the right arrow
- Then Dark is focused and chosen, and the page turns dark
- And the next arrow chooses System
- Test: apps/web/e2e/theme.spec.ts

## S640-22 · a11y

- Given the account page with the Appearance section
- When it is checked in light and then in dark
- Then it has no serious accessibility violation in either theme
- Test: apps/web/e2e/theme.spec.ts

## S640-23 · browser

- Given a signed-in person on a phone, 390 px wide
- When they scroll to Appearance on their account page and choose Dark
- Then the choice is in reach, and the page turns dark
- Test: apps/web/e2e/theme.spec.ts

## S640-24 · happy

- Given the home page, light for a visitor
- When a person signs in, chooses Dark and opens the home page
- Then the page is dark, and the home page's painting looks the same as it did in light
- Test: apps/web/e2e/theme.spec.ts
