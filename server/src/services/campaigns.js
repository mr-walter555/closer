import { config } from '../config.js';
import { Business, Conversation, Customer } from '../models/index.js';
import { loadBusinessWithTokens, sendTemplate } from './messaging.js';
import { moduleLogger } from '../logger.js';

const log = moduleLogger('birthdays');

const MONTHS = {
  jan: 1,
  january: 1,
  feb: 2,
  february: 2,
  mar: 3,
  march: 3,
  apr: 4,
  april: 4,
  may: 5,
  jun: 6,
  june: 6,
  jul: 7,
  july: 7,
  aug: 8,
  august: 8,
  sep: 9,
  sept: 9,
  september: 9,
  oct: 10,
  october: 10,
  nov: 11,
  november: 11,
  dec: 12,
  december: 12,
};

/** Parse a stored birthday ("14 Mar", "Mar 14", "MM-DD", "YYYY-MM-DD") into { month, day }. */
export function birthdayMonthDay(value) {
  const s = String(value || '').trim();
  if (!s) return null;

  const iso = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(s);
  if (iso) return { month: Number(iso[2]), day: Number(iso[3]) };

  const md = /^(\d{1,2})[-/](\d{1,2})$/.exec(s);
  if (md) return { month: Number(md[1]), day: Number(md[2]) };

  // "14 Mar", "14 March 1990", "Mar 14", "March 14, 1990"
  const dayFirst = /^(\d{1,2})\s+([A-Za-z]+)(?:\s+\d{4})?$/.exec(s);
  if (dayFirst && MONTHS[dayFirst[2].toLowerCase()])
    return { month: MONTHS[dayFirst[2].toLowerCase()], day: Number(dayFirst[1]) };
  const monthFirst = /^([A-Za-z]+)\s+(\d{1,2})(?:,?\s+\d{4})?$/.exec(s);
  if (monthFirst && MONTHS[monthFirst[1].toLowerCase()])
    return { month: MONTHS[monthFirst[1].toLowerCase()], day: Number(monthFirst[2]) };

  return null;
}

/** Calendar year/month/day in a business timezone. */
export function todayPartsInTz(now = new Date(), timeZone = 'Africa/Lagos') {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-US', { timeZone, year: 'numeric', month: 'numeric', day: 'numeric' })
      .formatToParts(now)
      .map((p) => [p.type, p.value])
  );
  return { year: Number(parts.year), month: Number(parts.month), day: Number(parts.day) };
}

export function birthdayMatches(birthday, parts) {
  const md = birthdayMonthDay(birthday);
  return Boolean(md && md.month === parts.month && md.day === parts.day);
}

export function birthdayParams(customer) {
  return [
    String(customer?.name || 'there')
      .trim()
      .split(/\s+/)[0] || 'there',
  ];
}

/**
 * Send a WhatsApp birthday greeting (approved template) to customers whose birthday is today,
 * once per year per customer. Runs daily on a cron; can also be triggered for one business.
 */
export async function runBirthdayCampaigns({ now = new Date(), businessId } = {}) {
  const query = { 'agent.birthdayEnabled': true };
  if (businessId) query._id = businessId;
  const businesses = await Business.find(query);
  const summary = { businesses: businesses.length, sent: 0, skipped: 0, failed: 0 };

  for (const business of businesses) {
    const full = await loadBusinessWithTokens(business._id);
    const wa = full?.channels?.whatsapp;
    const template = String(business.agent?.birthdayTemplate || '').trim() || config.birthdayTemplateName;
    if (!wa?.accessToken || !wa?.phoneNumberId || !template) {
      summary.skipped++;
      continue;
    }

    const today = todayPartsInTz(now, business.timezone || config.timezone);
    const customers = await Customer.find({
      business: business._id,
      birthday: { $nin: [null, ''] },
      'identities.whatsapp': { $exists: true },
    });

    for (const customer of customers) {
      if (customer.lastBirthdayGreetedYear === today.year) continue;
      if (!birthdayMatches(customer.birthday, today)) continue;
      try {
        const conversation = await Conversation.findOneAndUpdate(
          { business: business._id, customer: customer._id, channel: 'whatsapp' },
          { $setOnInsert: { business: business._id, customer: customer._id, channel: 'whatsapp' } },
          { upsert: true, returnDocument: 'after' }
        );
        await sendTemplate({
          conversationId: conversation._id,
          name: template,
          language: business.agent?.birthdayTemplateLang || config.birthdayTemplateLang,
          bodyParams: birthdayParams(customer),
          body: `🎂 Happy birthday from ${business.name}!`,
          sender: 'ai',
        });
        customer.lastBirthdayGreetedYear = today.year;
        await customer.save();
        summary.sent++;
      } catch (err) {
        summary.failed++;
        log.warn(
          { err, businessId: String(business._id), customerId: String(customer._id) },
          'birthday greeting not sent'
        );
      }
    }
  }
  return summary;
}
