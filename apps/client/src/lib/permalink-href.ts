interface LinkedPermalink {
  id: string;
  publicUrl: string;
  /** Missing or null while the passport is a draft. */
  publishedUrl?: string | null;
}

/**
 * Where a link in the back office to a permalink leads. A draft is only shown to people who are
 * signed in, and nobody is on another domain than this one, such as the organization's custom
 * domain. So a draft opens here instead of at its future public URL.
 */
export function permalinkHrefOf({ id, publicUrl, publishedUrl }: LinkedPermalink): string {
  return publishedUrl ? publicUrl : `/p/${id}`;
}
