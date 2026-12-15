import { config } from '../config.js';
import { loadBusinessWithTokens, templateComponents } from './messaging.js';
import { sendWhatsAppTemplate } from './channels/whatsapp.js';

/** Digits-only WhatsApp number (Meta wants the international number without "+" or spaces). */
export function normalizePhoneNumber(value) {
  return String(value || '').replace(/[^\d]/g, '');
}

/** Body parameters for the Money Brief template: business name, date, summary. */
export function briefTemplateParams(business, brief) {
  return [
    String(business?.name || '').slice(0, 120),
    String(brief?.date || ''),
    String(brief?.summary || '').slice(0, 900),
  ];
}

/**
 * Send a generated Money Brief to the owner's WhatsApp using an approved template.
 * Returns { sent, reason?, externalId?, template?, status? } — never throws, so cron can continue.
 */
export async function sendBriefToWhatsApp(business, brief) {
  const to = normalizePhoneNumber(business?.ownerWhatsApp);
  if (!to)
    return { sent: false, status: 400, reason: 'Add your WhatsApp number in Settings to receive the Money Brief.' };

  const full = await loadBusinessWithTokens(business._id);
  const wa = full?.channels?.whatsapp;
  if (!wa?.accessToken || !wa?.phoneNumberId) {
    return { sent: false, status: 400, reason: 'WhatsApp is not connected for this business.' };
  }
  const name = String(business.briefTemplateName || '').trim() || config.briefTemplateName;
  if (!name) return { sent: false, status: 400, reason: 'No Money Brief template is configured.' };

  try {
    const result = await sendWhatsAppTemplate({
      phoneNumberId: wa.phoneNumberId,
      accessToken: wa.accessToken,
      to,
      name,
      language: config.briefTemplateLang,
      components: templateComponents({ bodyParams: briefTemplateParams(business, brief) }),
    });
    return { sent: true, externalId: result.externalId, template: name };
  } catch (err) {
    return { sent: false, status: 502, reason: err.userMessage || err.message };
  }
}
