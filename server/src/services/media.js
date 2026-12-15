/**
 * Shared media helpers. Small inbound images/voice notes are stored as data URLs so they stay
 * viewable in the inbox after Meta's CDN links expire, and inbound images can go to Claude vision.
 */
export const MAX_MEDIA_BYTES = 1_500_000;

/** Fetch a remote media URL and return a data URL, or null when it fails or is too large. */
export async function fetchMediaAsDataUrl(url, { headers, maxBytes = MAX_MEDIA_BYTES, timeoutMs = 20_000 } = {}) {
  if (!url || !/^https?:\/\//i.test(url)) return null;
  try {
    const res = await fetch(url, { headers, signal: AbortSignal.timeout(timeoutMs) });
    if (!res.ok) return null;
    const type = (res.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
    if (!type || type === 'application/octet-stream') return null;
    const declared = Number(res.headers.get('content-length') || 0);
    if (declared && declared > maxBytes) return null;
    const buf = Buffer.from(await res.arrayBuffer());
    if (!buf.length || buf.length > maxBytes) return null;
    return `data:${type};base64,${buf.toString('base64')}`;
  } catch {
    return null;
  }
}

/** Turn a stored image (data URL or public URL) into an Anthropic image content block, or null. */
export function imageBlockFromMedia(mediaUrl) {
  if (typeof mediaUrl !== 'string') return null;
  const m = /^data:(image\/(?:jpeg|png|webp|gif));base64,([A-Za-z0-9+/=\s]+)$/i.exec(mediaUrl);
  if (m)
    return {
      type: 'image',
      source: { type: 'base64', media_type: m[1].toLowerCase(), data: m[2].replace(/\s+/g, '') },
    };
  if (/^https?:\/\//i.test(mediaUrl)) return { type: 'image', source: { type: 'url', url: mediaUrl } };
  return null;
}
