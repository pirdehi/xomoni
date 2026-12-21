'use client';
// The server's switches, handed down to My brand's menus (#630). The routes read them on the server (`server/menu.ts`)
// and wrap the brand's pages (`app/(brand)/layout.tsx`) and the dashboard (`app/dashboard/screen.tsx`) in
// `BrandMenuProvider`; every menu below reads them with `useBrandPlaces`. Without a provider, every switch is off, which
// is always safe: every place it leads to is there while the brand book is on.
import { type ReactNode, createContext, use, useMemo } from 'react';
import { type BrandMenuSwitches, SWITCHES_OFF } from '../domain/menu';
import { type BrandPlaces, brandPlaces } from './menu-entry';

const SwitchesContext = createContext<BrandMenuSwitches>(SWITCHES_OFF);

/** Hands the server's `switches` to every menu inside it. */
export function BrandMenuProvider({ switches, children }: { switches: BrandMenuSwitches; children: ReactNode }) {
  return <SwitchesContext value={switches}>{children}</SwitchesContext>;
}

/** The person's brand in the menus, for the switches the nearest {@link BrandMenuProvider} holds (all off without one). */
export function useBrandPlaces(): BrandPlaces {
  const { testsV2 } = use(SwitchesContext);
  return useMemo(() => brandPlaces({ testsV2 }), [testsV2]);
}
