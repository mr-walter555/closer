import { config } from '../config.js';

const EXTENSIONS = {
  'audio/ogg': 'ogg',
  'audio/opus': 'ogg',
  'audio/mpeg': 'mp3',
  'audio/mp3': 'mp3',
  'audio/mp4': 'm4a',
  'audio/m4a': 'm4a',
  'audio/wav': 'wav',
  'audio/webm': 'webm',
  'audio/amr': 'amr',
};

export const transcriptionEnabled = () => Boolean(config.transcription.apiKey);

/** Split a base64 data URL into MIME type and bytes. */
export function parseDataUrl(dataUrl) {
  const m = /^data:([^;,]+);base64,([\s\S]+)$/i.exec(String(dataUrl || ''));
  if (!m) return null;
  return { mime: m[1].toLowerCase(), buffer: Buffer.from(m[2].replace(/\s+/g, ''), 'base64') };
}

/**
 * Transcribe a voice note stored as a base64 data URL.
 * Uses any OpenAI-compatible /audio/transcriptions endpoint (Whisper). Returns the text, or
 * null when transcription is not configured or the media isn't audio.
 */
export async function transcribeAudioDataUrl(dataUrl) {
  const apiKey = config.transcription.apiKey;
  if (!apiKey) return null;
  const parsed = parseDataUrl(dataUrl);
  if (!parsed || !parsed.mime.startsWith('audio/')) return null;

  const form = new FormData();
  const filename = `voice.${EXTENSIONS[parsed.mime] || 'ogg'}`;
  form.append('file', new Blob([parsed.buffer], { type: parsed.mime }), filename);
  form.append('model', config.transcription.model);

  const res = await fetch(`${config.transcription.baseUrl}/audio/transcriptions`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${apiKey}` },
    body: form,
    signal: AbortSignal.timeout(30_000),
  });
  if (!res.ok) throw new Error(`Transcription failed (${res.status})`);
  const data = await res.json().catch(() => ({}));
  return String(data?.text || '').trim() || null;
}
