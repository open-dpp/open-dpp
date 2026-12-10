/**
 * Full-page navigation: for targets outside the SPA such as the Trusted Client's redirect URI, and
 * for a page of the SPA that has to start without anything the running application remembers.
 */
export function navigateTo(url: string): void {
  window.location.assign(url);
}
