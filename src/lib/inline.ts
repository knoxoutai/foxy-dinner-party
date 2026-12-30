const ESCAPES: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
};

export function escapeHtml(value: string): string {
  return value.replace(/[&<>"]/g, (char) => ESCAPES[char] ?? char);
}

/** Strip the small inline-mark vocabulary so JSON-LD can use plain answers. */
export function plainText(input: string): string {
  return input
    .replace(/\[([^\]]+)\]\((?:rsvp|\/[^)\s]+|https?:\/\/[^)\s]+)\)/g, '$1')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/\*([^*]+)\*/g, '$1');
}

/** Bold, italics, and a few safe link forms used in party copy. */
export function renderInline(input: string, rsvpUrl = '', rsvpExternal = true): string {
  const escaped = escapeHtml(input);
  const rsvp = escapeHtml(rsvpUrl);
  const rsvpAnchor = rsvpExternal
    ? `<a href="${rsvp}" target="_blank" rel="noopener noreferrer">$1<span class="sr-only"> (opens in a new tab)</span></a>`
    : `<a href="${rsvp}">$1</a>`;
  return escaped
    .replace(/\[([^\]]+)\]\(rsvp\)/g, rsvpAnchor)
    .replace(/\[([^\]]+)\]\((\/[^)\s]+)\)/g, '<a href="$2">$1</a>')
    .replace(
      /\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g,
      '<a href="$2" target="_blank" rel="noopener noreferrer">$1<span class="sr-only"> (opens in a new tab)</span></a>',
    )
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/\*([^*]+)\*/g, '<em>$1</em>');
}
