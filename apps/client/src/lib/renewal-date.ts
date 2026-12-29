/** The date a Quota starts over on (`reset` in the API), as a viewer with `locale` writes it. */
export function formatRenewalDate(reset: string, locale: string): string {
  return new Intl.DateTimeFormat(locale, { dateStyle: "long" }).format(new Date(reset));
}
