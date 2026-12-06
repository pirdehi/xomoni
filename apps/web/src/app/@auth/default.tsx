/**
 * The root layout's `@auth` slot on every address but the sign-in window's: nothing. The slot holds the window only
 * while a link on the site has led to `/login` or `/signup` (#605, ADR-0059).
 */
export default function NoAuthWindow() {
  return null;
}
