/**
 * The date a Quota starts over on (`resetDate` in the API), as a viewer with `locale` writes it.
 * It is a date on the calendar of the server and stays the same for a viewer in any time zone:
 * `Date` reads it as midnight UTC, so it is written in UTC too.
 */
export function formatRenewalDate(resetDate: string, locale: string): string {
  return new Intl.DateTimeFormat(locale, { dateStyle: "long", timeZone: "UTC" }).format(
    new Date(resetDate),
  );
}
