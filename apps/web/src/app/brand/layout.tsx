import { brandMenuSwitches } from '@/modules/brand/server/menu';
import { BrandMenuProvider } from '@/modules/brand/ui/brand-menu';

/**
 * Every brand page (#630): the server's switches handed to My brand's menus, so each place leads where its page is for
 * them (My Discovery to the five tests while `BRAND_TESTS_V2` is on). It draws nothing of its own; the proxy has already
 * answered the site's 404 while the brand book is off.
 */
export default function BrandLayout({ children }: LayoutProps<'/brand'>) {
  return <BrandMenuProvider switches={brandMenuSwitches()}>{children}</BrandMenuProvider>;
}
