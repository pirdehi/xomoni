// My Cloud's limits (ADR-0067 §4). Pure numbers, checked in the database and on the page.

/** The most times one person's sealed session may be opened in an hour, across every device. */
export const UNLOCKS_PER_HOUR = 10;
