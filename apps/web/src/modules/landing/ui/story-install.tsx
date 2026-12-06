'use client';
// The footprint chapter's install button (#304, #243), the one part of the home page's story that runs in the browser:
// on a computer, the store's own button once a store lists Xomoni, else a link to /install; on a phone or tablet, where
// Xomoni can't be installed, *Send to my computer* in its place. Under it, where Xomoni comes from.
import { listedStores, storeInSentence } from '../domain/store-install';
import { InstallOrSend } from './install-or-send';
import { InstallButton, useStoreListings } from './store-install';
import css from './home-story.module.css';

/** Where Xomoni comes from: the stores that list it, or, until one does, that the Chrome Web Store listing is coming. */
export function whereFrom(stores: readonly string[]): string {
  return stores.length === 0
    ? 'For Chrome, Edge and Brave on desktop. Chrome Web Store listing coming soon.'
    : `For Chrome, Edge and Brave on desktop, from ${stores.join(' or ')}.`;
}

/** *Get the extension* (or *Send to my computer* on a phone), and where it comes from. */
export function StoryInstall() {
  const stores = listedStores(useStoreListings()).map(storeInSentence);
  return (
    <div className={css.install}>
      <InstallOrSend>
        <InstallButton>Get the extension</InstallButton>
      </InstallOrSend>
      <p className={css.installNote}>{whereFrom(stores)}</p>
    </div>
  );
}
