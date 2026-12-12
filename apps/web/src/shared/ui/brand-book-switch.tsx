'use client';
// Whether the brand book is shown to everyone (`BRAND_BOOK=on`, #541), for the site's client components such as the
// header's account menu, which links *Your brand book* only while its pages exist (#687). The server decides
// (`modules/brand/server/flag.ts`'s `brandBookOn`, from the environment alone, so pages stay static); the root layout
// passes its answer down here, since a client component can't read the server's environment and `shared/` can't
// import a module.
import { type ReactNode, createContext, useContext } from 'react';

const BrandBookSwitch = createContext(false);

/** Gives the components below whether the brand book's pages are shown to everyone; the root layout sets it. */
export function BrandBookSwitchProvider({ on, children }: { on: boolean; children: ReactNode }) {
  return <BrandBookSwitch.Provider value={on}>{children}</BrandBookSwitch.Provider>;
}

/**
 * Whether the brand book's pages are shown to everyone: false outside `BrandBookSwitchProvider`, and false while the
 * switch only previews them to super-admins (`BRAND_BOOK=preview`), so no link leads a visitor to a page that 404s.
 */
export function useBrandBookOn(): boolean {
  return useContext(BrandBookSwitch);
}
