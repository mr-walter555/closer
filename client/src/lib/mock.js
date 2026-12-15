// Demo mode: an in-memory fake backend so the UI can be explored without the server.
// Enabled by opening the app with ?demo (see api.js). Data resets on page refresh.

const now = Date.now();
const ago = (min) => new Date(now - min * 60000).toISOString();
let seq = 1000;
const id = (p) => `${p}_${++seq}`;
const clone = (x) => structuredClone(x);
const money = (amount) =>
  new Intl.NumberFormat('en-NG', { style: 'currency', currency: 'NGN', maximumFractionDigits: 0 }).format(amount || 0);
const daysAgo = (n) => new Date(now - n * 86400000).toISOString();
/** A birthday n days from now, in the "14 Mar" form customers are stored with. */
const birthdayIn = (n) => new Date(now + n * 86400000).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
const day = (offset) => {
  const d = new Date(now - offset * 86400000);
  return d.toISOString().slice(0, 10);
};

const db = {
  businesses: [{ _id: 'biz_1', name: "Ada's Closet", ownerId: 'user_demo' }],
  business: {
    _id: 'biz_1',
    name: "Ada's Closet",
    currency: 'NGN',
    timezone: 'Africa/Lagos',
    agent: {
      enabled: true,
      displayName: 'Ada',
      persona: 'Warm, upbeat and helpful. Uses light Nigerian English, never pushy.',
      instructions:
        'No refunds on sale items. Exchanges within 7 days.\nOpening hours: Mon–Sat 9am–6pm.\nSizes run small, suggest one size up for wrap dresses.',
      tone: 'warm', // formal | warm | playful | pidgin
      maxDiscountPercent: 10,
      autoPaymentLinks: true, // send payment links without asking you first
      requireApproval: false, // draft replies for a human to approve
      handoffKeywords: ['refund', 'manager', 'complaint'],
      handoffWhen: { upset: true, bigOrder: true, asksHuman: false },
      handoffOrderOver: 100000,
      followUpsEnabled: true, // one gentle reminder for unpaid payment links
      followUpAfterHours: 4,
      birthdayEnabled: true, // WhatsApp template greeting once a year
      birthdayTemplate: 'birthday_greeting',
    },
    ownerWhatsApp: '+234 801 234 5678',
    briefTemplateName: 'money_brief',
    channels: {
      // dailyLimit is demo-only (Meta's messaging tier); everything else matches the real server's shape.
      whatsapp: {
        enabled: true,
        status: 'connected',
        phoneNumberId: '109876543210',
        businessAccountId: '204060801234',
        displayPhone: '+234 801 234 5678',
        verifiedName: "Ada's Closet",
        hasToken: true,
        quality: 'high',
        dailyLimit: 1000,
      },
      // An older Instagram-login connection, so the demo shows the "reconnect before it expires" strip.
      instagram: {
        enabled: true,
        igUserId: '17841400000000',
        username: 'adascloset.ng',
        hasToken: true,
        connectedVia: 'instagram_login',
        status: 'connected',
        tokenExpiresAt: new Date(now + 39 * 86400000).toISOString(),
      },
      messenger: { enabled: false, hasToken: false },
      tiktok: { enabled: false, hasToken: false },
    },
    meta: { hasFacebookLogin: false },
    paystack: { hasKey: true, callbackUrl: '' },
    bankTransfer: { bankName: 'GTBank', accountName: "ADA'S CLOSET LTD", accountNumber: '0123456789' },
    plan: { id: 'growth', status: 'trialing', trialEndsAt: new Date(now + 9 * 86400000).toISOString() },
  },
  products: [
    {
      _id: 'p1',
      name: 'Ankara Wrap Dress',
      price: 18500,
      stock: 12,
      category: 'Dresses',
      sku: 'ANK-WD',
      description: 'Midi wrap dress in bold Ankara print. Sizes 8-18.',
      active: true,
    },
    {
      _id: 'p2',
      name: 'Adire Two-Piece Set',
      price: 24000,
      stock: 6,
      category: 'Sets',
      sku: 'ADR-2P',
      description: 'Hand-dyed adire top and wide-leg trousers.',
      active: true,
    },
    {
      _id: 'p3',
      name: 'Beaded Clutch',
      price: 9500,
      stock: 20,
      category: 'Accessories',
      sku: 'BD-CL',
      description: 'Handmade beaded evening clutch, gold or coral.',
      active: true,
    },
    // askedThisWeek is a demo-only extra the Products cards can show.
    {
      _id: 'p4',
      name: 'Aso-Oke Gele',
      price: 15000,
      stock: null,
      category: 'Accessories',
      sku: 'ASO-GL',
      description: 'Pre-tied aso-oke gele, made to order.',
      active: true,
      leadTimeDays: 5,
    },
    {
      _id: 'p5',
      name: 'Linen Kaftan (Men)',
      price: 21000,
      stock: 0,
      category: 'Menswear',
      sku: 'LN-KF',
      description: 'Breathable linen kaftan, S-XXL.',
      active: false,
      askedThisWeek: 2,
    },
  ],
  // createdAt = when they first messaged (drives "Customer since" and the "New this week" tab).
  // Delivery zones, shaped like the server's /delivery-zones. ordersLast30 feeds Coverage.
  deliveryZones: [
    {
      _id: 'z1',
      name: 'Lagos Island',
      areas: ['Lekki', 'Ajah', 'VI', 'Ikoyi', 'Lagos Island'],
      fee: 3000,
      minDays: 1,
      maxDays: 2,
      active: true,
      ordersLast30: 18,
    },
    {
      _id: 'z2',
      name: 'Lagos Mainland',
      areas: ['Ikeja', 'Yaba', 'Surulere', 'Gbagada', 'Ikorodu'],
      fee: 3500,
      minDays: 1,
      maxDays: 2,
      active: true,
      ordersLast30: 11,
    },
    {
      _id: 'z3',
      name: 'South-West states',
      areas: ['Ogun', 'Oyo (Ibadan)', 'Osun', 'Ondo', 'Ekiti'],
      fee: 5000,
      minDays: 3,
      maxDays: 5,
      active: true,
      ordersLast30: 6,
    },
    {
      _id: 'z4',
      name: 'Rest of Nigeria',
      areas: ['Abuja', 'Port Harcourt', 'Enugu', 'Kano', 'Benin City'],
      fee: 5000,
      minDays: 3,
      maxDays: 5,
      active: true,
      ordersLast30: 3,
    },
    {
      _id: 'z5',
      name: 'Pickup in store',
      type: 'pickup',
      areas: ['Admiralty Way, Lekki'],
      hours: 'Mon–Sat',
      fee: 0,
      minDays: 0,
      maxDays: 0,
      active: false,
      ordersLast30: 2,
    },
  ],
  customers: [
    {
      _id: 'c1',
      createdAt: daysAgo(125),
      name: 'Chiamaka Obi',
      phone: '+2348031112222',
      identities: { whatsapp: '2348031112222' },
      totalSpent: 52000,
      ordersCount: 3,
      lastSeenAt: ago(3),
      birthday: '14 Mar',
      notes: 'Prefers delivery after 4pm.',
      facts: [
        { key: 'dress_size', value: '12' },
        { key: 'city', value: 'Lekki, Lagos' },
        { key: 'favourite_colour', value: 'Emerald' },
        { key: 'delivery_preference', value: 'Delivery after 4pm' },
      ],
    },
    {
      _id: 'c2',
      createdAt: daysAgo(2),
      name: 'Tunde Bakare',
      phone: '+2348095553333',
      identities: { whatsapp: '2348095553333' },
      totalSpent: 0,
      ordersCount: 0,
      lastSeenAt: ago(18),
      notes: '',
      facts: [{ key: 'city', value: 'Ibadan' }],
    },
    {
      _id: 'c3',
      createdAt: daysAgo(20),
      name: 'zainab.styles',
      phone: '',
      identities: { instagram: '9988776655' },
      totalSpent: 24000,
      ordersCount: 1,
      lastSeenAt: ago(42),
      notes: '',
      facts: [{ key: 'occasion', value: 'Wedding guest, Dec 20' }],
    },
    {
      _id: 'c4',
      createdAt: daysAgo(40),
      name: 'Ifeoma N.',
      phone: '+2348127778888',
      identities: { whatsapp: '2348127778888', instagram: '1122334455' },
      totalSpent: 9500,
      ordersCount: 1,
      lastSeenAt: ago(160),
      notes: 'Asked about a refund on a sale item.',
      facts: [],
    },
    {
      _id: 'c5',
      createdAt: daysAgo(70),
      name: 'Kemi Adeyemi',
      phone: '+2347064449999',
      identities: { whatsapp: '2347064449999' },
      totalSpent: 37500,
      ordersCount: 2,
      lastSeenAt: ago(1500),
      birthday: birthdayIn(9),
      notes: '',
      facts: [{ key: 'dress_size', value: '10' }],
    },
    {
      _id: 'c6',
      createdAt: daysAgo(3),
      name: 'dayo.fits',
      phone: '',
      identities: { instagram: '5566778899' },
      totalSpent: 0,
      ordersCount: 0,
      lastSeenAt: ago(3000),
      notes: '',
      facts: [{ key: 'wants', value: 'Wants the kaftan restocked' }],
    },
  ],
  conversations: [
    { _id: 'v1', channel: 'whatsapp', customerId: 'c1', mode: 'ai', unread: 2 },
    { _id: 'v2', channel: 'whatsapp', customerId: 'c2', mode: 'ai', unread: 0 },
    // `summary` is demo-only: a one-line gist of the chat (the real server doesn't store one yet).
    {
      _id: 'v3',
      channel: 'instagram',
      customerId: 'c3',
      mode: 'ai',
      unread: 1,
      summary: 'Asking for a discount on 2 geles',
    },
    {
      _id: 'v4',
      channel: 'whatsapp',
      customerId: 'c4',
      mode: 'human',
      unread: 1,
      handoffReason: 'Customer mentioned "refund"',
      summary: 'Wants a refund on a clutch with a broken clasp.',
    },
    { _id: 'v5', channel: 'whatsapp', customerId: 'c5', mode: 'closed', unread: 0 },
    { _id: 'v6', channel: 'instagram', customerId: 'c6', mode: 'ai', unread: 0, igExpired: true },
  ],
  messages: {
    v1: [
      ['in', 'customer', 'Hi! Is the Ankara wrap dress still available in size 12?', 9],
      [
        'out',
        'ai',
        "Hi Chiamaka! Yes, we have the Ankara Wrap Dress in size 12. It's ₦18,500. Would you like the emerald or the orange print?",
        8,
      ],
      ['in', 'customer', 'Emerald please. And how much is delivery to Lekki?', 6],
      [
        'out',
        'ai',
        'Great choice! Delivery within Lagos is ₦3,000 and takes 1-2 days. Shall I send you a payment link?',
        5,
      ],
      ['in', 'customer', 'Yes please', 4],
      ['sys', 'system', 'Ada created a payment link · ₦21,500', 4],
      ['out', 'ai', 'Here you go: https://checkout.paystack.com/demo-cls-8f2kq1 — once paid, we dispatch same day!', 4],
      ['in', 'customer', 'Paying now', 3],
    ],
    v2: [
      ['in', 'customer', 'Good afternoon, do you deliver to Ibadan?', 22],
      [
        'out',
        'ai',
        'Good afternoon Tunde! Yes, we do. Delivery outside Lagos is ₦5,000 and takes 3-5 days. What are you shopping for today?',
        21,
      ],
      ['in', 'customer', 'Something for my wife. Her birthday is next week', 18],
      [
        'out',
        'ai',
        'Lovely! Our Adire Two-Piece Set (₦24,000) and Beaded Clutch (₦9,500) are popular gifts. Do you know her size?',
        18,
      ],
    ],
    v3: [
      ['in', 'customer', 'Hey, saw the gele on your page. Can you make it in wine colour?', 50],
      [
        'out',
        'ai',
        'Hi Zainab! Yes, our Aso-Oke Gele is made to order, so wine is no problem. It takes about 5 days. Is this for the wedding on Dec 20?',
        49,
      ],
      ['in', 'customer', 'Yes! Can I get a discount if I buy 2?', 42],
    ],
    v4: [
      ['in', 'customer', 'The clutch I bought last week has a broken clasp', 175],
      ['out', 'ai', "I'm so sorry about that, Ifeoma! Could you send a photo of the clasp?", 174],
      ['in', 'customer', 'I want a refund please', 160],
      ['sys', 'system', 'Handed to a human: customer mentioned "refund"', 160],
    ],
    v5: [
      ['in', 'customer', 'Received the dress, it fits perfectly! Thank you', 1505],
      ['out', 'human', 'So glad you love it, Kemi! Tag us when you wear it.', 1500],
      ['sys', 'system', 'Conversation closed', 1500],
    ],
    v6: [
      ['in', 'customer', 'How much is the kaftan?', 3010],
      [
        'out',
        'ai',
        "Hi! The Linen Kaftan is currently out of stock, but I can let you know when it's back. Want me to?",
        3005,
      ],
    ],
  },
  orders: [
    {
      _id: 'o1',
      paymentReference: 'CLS-8F2KQ1',
      conversation: 'v1',
      customerId: 'c1',
      items: [{ name: 'Ankara Wrap Dress', quantity: 1 }],
      delivery: { area: 'Lekki', fee: 3000 },
      total: 21500,
      currency: 'NGN',
      status: 'pending_payment',
      createdBy: 'ai',
      createdAt: ago(4),
    },
    {
      _id: 'o2',
      paymentReference: 'CLS-7D1MZ8',
      conversation: 'v3',
      customerId: 'c3',
      items: [{ name: 'Adire Two-Piece Set', quantity: 1 }],
      delivery: { area: 'Ikeja, Lagos', fee: 0 },
      total: 24000,
      currency: 'NGN',
      status: 'paid',
      createdBy: 'ai',
      createdAt: ago(1440),
    },
    {
      _id: 'o3',
      paymentReference: 'CLS-5B9XW2',
      conversation: 'v1',
      customerId: 'c1',
      items: [{ name: 'Beaded Clutch', quantity: 2 }],
      total: 19000,
      currency: 'NGN',
      status: 'fulfilled',
      createdBy: 'ai',
      createdAt: ago(4320),
    },
    {
      _id: 'o4',
      paymentReference: 'CLS-3A6PL4',
      conversation: 'v5',
      customerId: 'c5',
      items: [
        { name: 'Ankara Wrap Dress', quantity: 1 },
        { name: 'Aso-Oke Gele', quantity: 1 },
      ],
      delivery: { area: 'Ibadan', fee: 0 },
      total: 33500,
      currency: 'NGN',
      status: 'paid',
      createdBy: 'human',
      createdAt: ago(2880),
    },
    {
      _id: 'o5',
      paymentReference: 'CLS-2C4TR7',
      conversation: 'v4',
      customerId: 'c4',
      items: [{ name: 'Beaded Clutch', quantity: 1 }],
      total: 9500,
      currency: 'NGN',
      status: 'paid',
      createdBy: 'ai',
      createdAt: ago(10080),
    },
    {
      _id: 'o6',
      paymentReference: 'CLS-1E8NV5',
      conversation: 'v2',
      customerId: 'c2',
      items: [{ name: 'Adire Two-Piece Set', quantity: 1 }],
      total: 24000,
      currency: 'NGN',
      status: 'failed',
      createdBy: 'ai',
      createdAt: ago(5000),
    },
  ],
  briefs: [
    {
      _id: 'b1',
      date: day(1),
      summary:
        "Yesterday brought in ₦57,500 from 2 paid orders — your best Tuesday this month. The Adire Two-Piece Set is moving fast (only 6 left), so consider restocking before the weekend.\n\nOne thing needs you: Ifeoma is asking for a refund on a clutch with a broken clasp. The AI handed it over because sale items aren't refundable — a quick exchange offer could keep her happy.",
      stats: {
        revenue: 57500,
        ordersPaid: 2,
        conversionRate: 67,
        pendingPayments: { value: 18500, count: 1 },
        conversations: 14,
        channels: { whatsapp: 10, instagram: 4 },
        aiReplies: 41,
        humanReplies: 3,
        waitingForHuman: 1,
        newCustomers: 4,
        topProducts: [
          { name: 'Adire Two-Piece Set', quantity: 1, revenue: 24000 },
          { name: 'Ankara Wrap Dress', quantity: 1, revenue: 18500 },
          { name: 'Aso-Oke Gele', quantity: 1, revenue: 15000 },
        ],
      },
    },
    {
      _id: 'b2',
      date: day(2),
      summary:
        'A quieter Monday: ₦19,000 from one order (2 beaded clutches). The AI handled all 9 conversations without needing you.',
      stats: {
        revenue: 19000,
        ordersPaid: 1,
        conversionRate: 50,
        pendingPayments: { value: 24000, count: 1 },
        conversations: 9,
        channels: { whatsapp: 7, instagram: 2 },
        aiReplies: 26,
        humanReplies: 0,
        waitingForHuman: 0,
        newCustomers: 2,
        topProducts: [{ name: 'Beaded Clutch', quantity: 2, revenue: 19000 }],
      },
    },
    {
      _id: 'b3',
      date: day(3),
      summary:
        'Sunday was slow, as usual — no paid orders, but 5 people asked about the Aso-Oke Gele for December weddings.',
      stats: {
        revenue: 0,
        ordersPaid: 0,
        conversionRate: null,
        pendingPayments: { value: 0, count: 0 },
        conversations: 5,
        channels: { whatsapp: 3, instagram: 2 },
        aiReplies: 12,
        humanReplies: 0,
        waitingForHuman: 0,
        newCustomers: 3,
        topProducts: [],
      },
    },
    // Four more days so the Dashboard's 7-day chart has a full week.
    {
      _id: 'b4',
      date: day(4),
      summary: 'A strong Saturday: ₦42,500 from 2 orders.',
      stats: {
        revenue: 42500,
        ordersPaid: 2,
        conversionRate: 50,
        pendingPayments: { value: 0, count: 0 },
        conversations: 12,
        channels: { whatsapp: 8, instagram: 4 },
        aiReplies: 35,
        humanReplies: 1,
        waitingForHuman: 0,
        newCustomers: 3,
        topProducts: [
          { name: 'Adire Two-Piece Set', quantity: 1, revenue: 24000 },
          { name: 'Ankara Wrap Dress', quantity: 1, revenue: 18500 },
        ],
      },
    },
    {
      _id: 'b5',
      date: day(5),
      summary: 'Friday brought ₦33,500 from one order.',
      stats: {
        revenue: 33500,
        ordersPaid: 1,
        conversionRate: 33,
        pendingPayments: { value: 9500, count: 1 },
        conversations: 10,
        channels: { whatsapp: 7, instagram: 3 },
        aiReplies: 28,
        humanReplies: 0,
        waitingForHuman: 0,
        newCustomers: 2,
        topProducts: [
          { name: 'Ankara Wrap Dress', quantity: 1, revenue: 18500 },
          { name: 'Aso-Oke Gele', quantity: 1, revenue: 15000 },
        ],
      },
    },
    {
      _id: 'b6',
      date: day(6),
      summary: 'Thursday: ₦9,500 from a beaded clutch.',
      stats: {
        revenue: 9500,
        ordersPaid: 1,
        conversionRate: 50,
        pendingPayments: { value: 0, count: 0 },
        conversations: 7,
        channels: { whatsapp: 5, instagram: 2 },
        aiReplies: 19,
        humanReplies: 0,
        waitingForHuman: 0,
        newCustomers: 1,
        topProducts: [{ name: 'Beaded Clutch', quantity: 1, revenue: 9500 }],
      },
    },
    {
      _id: 'b7',
      date: day(7),
      summary: 'Wednesday: ₦27,500 from 2 orders.',
      stats: {
        revenue: 27500,
        ordersPaid: 2,
        conversionRate: 67,
        pendingPayments: { value: 0, count: 0 },
        conversations: 8,
        channels: { whatsapp: 5, instagram: 3 },
        aiReplies: 22,
        humanReplies: 1,
        waitingForHuman: 0,
        newCustomers: 2,
        topProducts: [
          { name: 'Ankara Wrap Dress', quantity: 1, revenue: 18500 },
          { name: 'Beaded Clutch', quantity: 1, revenue: 9000 },
        ],
      },
    },
    // The week before, so the Dashboard can show "vs last 7 days".
    ...[
      [8, 31500, 1, 9],
      [9, 15000, 1, 6],
      [10, 24000, 1, 8],
      [11, 41000, 2, 11],
      [12, 0, 0, 4],
      [13, 18500, 1, 7],
      [14, 30000, 1, 9],
    ].map(([d, revenue, ordersPaid, conversations]) => ({
      _id: `b${d}`,
      date: day(d),
      summary: '',
      stats: {
        revenue,
        ordersPaid,
        conversionRate: null,
        pendingPayments: { value: 0, count: 0 },
        conversations,
        channels: { whatsapp: Math.ceil(conversations * 0.7), instagram: Math.floor(conversations * 0.3) },
        aiReplies: conversations * 3,
        humanReplies: 1,
        waitingForHuman: 0,
        newCustomers: 1,
        topProducts: [],
      },
    })),
  ],
};

// Every order gets a Paystack-style checkout URL (the real API stores this as paymentUrl).
const payUrl = (ref) => `https://checkout.paystack.com/demo-${ref.toLowerCase()}`;
for (const o of db.orders) {
  o.paymentUrl = payUrl(o.paymentReference);
  // Match the real Order model: unit prices, subtotal, discount, delivery fee, paidAt.
  for (const it of o.items) it.unitPrice ??= db.products.find((p) => p.name === it.name)?.price ?? 0;
  o.subtotal = o.items.reduce((s, it) => s + it.unitPrice * it.quantity, 0);
  o.deliveryFee = o.delivery?.fee || 0;
  o.deliveryZoneName = o.delivery?.area || undefined;
  o.discount = Math.max(0, o.subtotal + o.deliveryFee - o.total);
  if (o.status === 'paid' || o.status === 'fulfilled')
    o.paidAt = new Date(new Date(o.createdAt).getTime() + 20 * 60000).toISOString();
  if (o.status === 'fulfilled') o.fulfilledAt = new Date(new Date(o.createdAt).getTime() + 2 * 86400000).toISOString();
  if (o.createdBy === 'human') o.createdBy = 'agent';
}

// Turn compact message tuples into message objects.
for (const [cid, list] of Object.entries(db.messages)) {
  db.messages[cid] = list.map(([dir, sender, text, min]) => ({
    _id: id('m'),
    direction: dir === 'in' ? 'inbound' : dir === 'out' ? 'outbound' : 'system',
    sender,
    text,
    // Older outbound messages have been read; Tunde hasn't opened the latest reply yet (below).
    status: dir === 'in' ? 'received' : 'read',
    createdAt: ago(min),
    updatedAt: dir === 'out' ? ago(Math.max(min - 1, 0)) : ago(min),
  }));
}
db.messages.v2.at(-1).status = 'delivered';

const customer = (cid) => db.customers.find((c) => c._id === cid);
const convView = (v) => {
  const msgs = db.messages[v._id] || [];
  const last = msgs.at(-1);
  // The preview shows the last real message (not a system note or an unsent draft), and who sent it.
  const lastReal = msgs.filter((m) => m.direction !== 'system' && m.status !== 'draft').at(-1);
  const lastIn = msgs.filter((m) => m.direction === 'inbound').at(-1);
  return {
    ...v,
    customer: customer(v.customerId),
    lastMessageAt: last?.createdAt,
    lastInboundAt: lastIn?.createdAt,
    lastMessagePreview: lastReal?.text || '',
    lastMessageSender: lastReal?.sender,
  };
};
const orderView = (o) => ({ ...o, customer: customer(o.customerId) });
const pushMsg = (cid, direction, sender, text, status) => {
  const at = new Date().toISOString();
  const m = {
    _id: id('m'),
    direction,
    sender,
    text,
    status: status || (direction === 'inbound' ? 'received' : 'sent'),
    createdAt: at,
    updatedAt: at,
  };
  (db.messages[cid] ||= []).push(m);
  // WhatsApp reports delivery and read receipts a moment later; Instagram doesn't.
  const conv = db.conversations.find((c) => c._id === cid);
  if (direction === 'outbound' && m.status !== 'draft' && conv?.channel === 'whatsapp') {
    setTimeout(() => Object.assign(m, { status: 'delivered', updatedAt: new Date().toISOString() }), 1500);
    setTimeout(() => Object.assign(m, { status: 'read', updatedAt: new Date().toISOString() }), 5000);
  }
  return m;
};
const findMessage = (mid) => {
  for (const [cid, list] of Object.entries(db.messages)) {
    const idx = list.findIndex((m) => m._id === mid);
    if (idx !== -1) return { cid, list, idx, msg: list[idx] };
  }
  return null;
};
const notFound = () => {
  const e = new Error('Not found (demo)');
  e.status = 404;
  throw e;
};
/** The Facebook Pages a demo owner "gave Closer access to": one with Instagram linked, one without. */
const demoPages = () => [
  {
    id: 'pg_demo_1',
    name: db.business.name,
    picture: null,
    instagram: { id: '17841400000000', username: 'adascloset.ng', picture: null },
  },
  { id: 'pg_demo_2', name: `${db.business.name} Outlet`, picture: null, instagram: null },
];

const routes = [
  [
    'GET',
    /^\/me$/,
    () => ({
      userId: 'user_demo',
      user: { name: 'Amaka Eze', email: 'amaka@adascloset.ng', role: 'owner' },
      businesses: db.businesses,
    }),
  ],
  [
    'POST',
    /^\/businesses$/,
    (_, b) => {
      const biz = { _id: id('biz'), name: b.name };
      db.businesses.push(biz);
      db.business.name = b.name;
      if (b.currency) db.business.currency = b.currency;
      return biz;
    },
  ],

  [
    'GET',
    /^\/conversations$/,
    (_, __, q) => {
      const term = (q.get('q') || '').toLowerCase();
      return db.conversations
        .map(convView)
        .filter(
          (c) => (!q.get('mode') || c.mode === q.get('mode')) && (!q.get('channel') || c.channel === q.get('channel'))
        )
        .filter(
          (c) =>
            !term || `${c.customer?.name} ${c.customer?.phone} ${c.lastMessagePreview}`.toLowerCase().includes(term)
        )
        .sort((a, b) => new Date(b.lastMessageAt) - new Date(a.lastMessageAt));
    },
  ],
  [
    'GET',
    /^\/conversations\/([^/]+)$/,
    ([cid]) => {
      const v = db.conversations.find((c) => c._id === cid) || notFound();
      return {
        conversation: convView(v),
        messages: db.messages[cid] || [],
        orders: db.orders.filter((o) => o.customerId === v.customerId),
        canReply: !v.igExpired,
        replyBlockedReason: v.igExpired
          ? "It's been more than 7 days since this customer last messaged on Instagram, so Meta doesn't allow a reply until they message again."
          : null,
        humanAgentTag: false,
      };
    },
  ],
  [
    'POST',
    /^\/conversations\/([^/]+)\/read$/,
    ([cid]) => {
      const v = db.conversations.find((c) => c._id === cid);
      if (v) v.unread = 0;
      return { ok: true };
    },
  ],
  [
    'POST',
    /^\/conversations\/([^/]+)\/messages$/,
    async ([cid], b) => {
      await new Promise((r) => setTimeout(r, 600)); // a little latency so optimistic sending is visible
      const v = db.conversations.find((c) => c._id === cid) || notFound();
      v.mode = 'human';
      db.messages[cid] = (db.messages[cid] || []).filter((m) => m.status !== 'draft');
      return pushMsg(cid, 'outbound', 'human', b.text);
    },
  ],
  [
    'POST',
    /^\/conversations\/([^/]+)\/mode$/,
    ([cid], b) => {
      const v = db.conversations.find((c) => c._id === cid) || notFound();
      v.mode = b.mode;
      if (b.mode !== 'human') v.handoffReason = undefined;
      if (b.mode === 'ai') db.messages[cid] = (db.messages[cid] || []).filter((m) => m.status !== 'draft');
      if (b.mode === 'closed') pushMsg(cid, 'system', 'system', 'Conversation closed');
      if (b.mode === 'ai' && b.replyNow)
        pushMsg(cid, 'outbound', 'ai', "Thanks for your patience! I'm back to help. What else can I do for you?");
      return { ok: true };
    },
  ],
  [
    'POST',
    /^\/conversations\/([^/]+)\/payment-link$/,
    ([cid], b) => {
      const v = db.conversations.find((c) => c._id === cid) || notFound();
      const items = b.items.map((i) => {
        const p = db.products.find((x) => x._id === i.productId);
        return { name: p.name, quantity: i.quantity, unitPrice: p.price };
      });
      const zone = b.deliveryZoneId ? db.deliveryZones.find((z) => z._id === b.deliveryZoneId) : null;
      const deliveryFee = zone?.fee || 0;
      const goods = items.reduce((s, i) => s + i.unitPrice * i.quantity, 0);
      const total = goods + deliveryFee;
      const ref = `CLS-${Math.random().toString(36).slice(2, 8).toUpperCase()}`;
      const bank = db.business.bankTransfer || {};
      const useTransfer = Boolean(bank.bankName && bank.accountName && bank.accountNumber);
      const order = {
        _id: id('o'),
        paymentReference: ref,
        paymentMethod: useTransfer ? 'bank_transfer' : 'paystack',
        ...(useTransfer ? { bankTransfer: { ...bank } } : { paymentUrl: payUrl(ref) }),
        conversation: cid,
        customerId: v.customerId,
        items,
        subtotal: goods,
        discount: 0,
        deliveryFee,
        deliveryZoneName: zone?.name,
        total,
        currency: 'NGN',
        status: 'pending_payment',
        createdBy: 'agent',
        followUpsSent: 0,
        createdAt: new Date().toISOString(),
      };
      db.orders.unshift(order);
      const delivery = deliveryFee ? ` (includes ${money(deliveryFee)} delivery to ${zone.name})` : '';
      const message = pushMsg(
        cid,
        'outbound',
        'human',
        useTransfer
          ? `Please transfer ${money(total)}${delivery} for ${items.map((i) => `${i.quantity} x ${i.name}`).join(', ')} to:\n${bank.bankName}\nAccount name: ${bank.accountName}\nAccount number: ${bank.accountNumber}\nReference: ${ref}\nOur team will confirm once payment is received.`
          : `Here's your payment link for ${items.map((i) => `${i.quantity} x ${i.name}`).join(', ')}${delivery}: ${order.paymentUrl}`
      );
      message.meta = { orderIds: [order._id] };
      return { order, message };
    },
  ],
  [
    'PATCH',
    /^\/orders\/([^/]+)$/,
    ([oid], b) => {
      const order = db.orders.find((o) => o._id === oid) || notFound();
      const allowed = { paid: ['fulfilled'], pending_payment: ['cancelled'] };
      if (!(allowed[order.status] || []).includes(b.status)) {
        throw Object.assign(new Error(`A ${order.status} order cannot be changed to ${b.status}`), { status: 409 });
      }
      order.status = b.status;
      if (b.status === 'fulfilled') order.fulfilledAt = new Date().toISOString();
      return orderView(order);
    },
  ],
  [
    'POST',
    /^\/messages\/([^/]+)\/approve$/,
    ([mid]) => {
      const f = findMessage(mid);
      if (!f || f.msg.status !== 'draft') notFound();
      f.msg.status = 'sent';
      f.msg.updatedAt = new Date().toISOString();
      return f.msg;
    },
  ],
  [
    'POST',
    /^\/messages\/([^/]+)\/discard$/,
    ([mid]) => {
      const f = findMessage(mid);
      if (!f || f.msg.status !== 'draft') notFound();
      f.list.splice(f.idx, 1);
      return { ok: true };
    },
  ],
  [
    'GET',
    /^\/channels\/whatsapp\/templates$/,
    () => ({
      templates: [
        {
          name: 'payment_reminder',
          language: 'en_US',
          category: 'UTILITY',
          body: 'Hi {{1}}, just a reminder that your order {{2}} is awaiting payment. Reply here if you need help.',
          variables: 2,
        },
        {
          name: 'order_ready',
          language: 'en_US',
          category: 'UTILITY',
          body: 'Hi {{1}}, your order is ready! Let us know when you would like it delivered.',
          variables: 1,
        },
        {
          name: 'hello_world',
          language: 'en_US',
          category: 'UTILITY',
          body: 'Hello customer, welcome to our store. How can we help you today?',
          variables: 0,
        },
      ],
    }),
  ],
  [
    'POST',
    /^\/conversations\/([^/]+)\/template$/,
    ([cid], b) => {
      const v = db.conversations.find((c) => c._id === cid) || notFound();
      if (v.channel !== 'whatsapp')
        throw Object.assign(new Error('Templates are only available for WhatsApp conversations'), { status: 400 });
      const text = b.body || `[template: ${b.name}] ${(b.bodyParams || []).join(' · ')}`.trim();
      return pushMsg(cid, 'outbound', 'human', text);
    },
  ],
  [
    'POST',
    /^\/orders\/([^/]+)\/follow-up$/,
    ([oid]) => {
      const order = db.orders.find((o) => o._id === oid) || notFound();
      if (order.status !== 'pending_payment')
        throw Object.assign(new Error('Only unpaid orders can be followed up'), { status: 409 });
      const items = order.items.map((i) => `${i.quantity > 1 ? `${i.quantity} × ` : ''}${i.name}`).join(', ');
      const intro = `Hi! Just a gentle reminder about your order (${items}) — ${money(order.total)}.`;
      const text =
        order.paymentMethod === 'bank_transfer'
          ? `${intro}\nPlease transfer to ${order.bankTransfer.bankName} · ${order.bankTransfer.accountName} · ${order.bankTransfer.accountNumber}, using reference ${order.paymentReference}.\nLet us know once you've paid!`
          : `${intro}\nYou can complete payment here: ${order.paymentUrl}`;
      const message = pushMsg(order.conversation, 'outbound', 'human', text);
      order.followUpsSent = (order.followUpsSent || 0) + 1;
      order.lastFollowUpAt = new Date().toISOString();
      return { order: orderView(order), message };
    },
  ],
  [
    'POST',
    /^\/orders\/([^/]+)\/mark-paid$/,
    ([oid]) => {
      const order = db.orders.find((o) => o._id === oid) || notFound();
      if (order.paymentMethod !== 'bank_transfer')
        throw new Error('Only bank-transfer orders can be manually confirmed');
      if (order.status === 'pending_payment') {
        order.status = 'paid';
        order.paidAt = new Date().toISOString();
        order.paymentConfirmedAt = order.paidAt;
        if (order.conversation)
          pushMsg(
            order.conversation,
            'outbound',
            'human',
            `Payment received, thank you! 🎉\nOrder ${order.paymentReference}\nTotal: ${money(order.total)}\nWe'll be in touch about delivery shortly.`
          );
      }
      return orderView(order);
    },
  ],

  [
    'POST',
    /^\/dev\/simulate$/,
    (_, b) => {
      let c = db.customers.find((x) => x.phone === b.from || Object.values(x.identities || {}).includes(b.from));
      if (!c) {
        c = {
          _id: id('c'),
          name: b.name,
          phone: b.channel === 'whatsapp' ? b.from : '',
          identities: { [b.channel]: b.from },
          totalSpent: 0,
          ordersCount: 0,
          lastSeenAt: new Date().toISOString(),
          notes: '',
          facts: [],
        };
        db.customers.unshift(c);
      }
      let v = db.conversations.find((x) => x.customerId === c._id && x.channel === b.channel);
      if (!v) {
        v = { _id: id('v'), channel: b.channel, customerId: c._id, mode: 'ai', unread: 0 };
        db.conversations.unshift(v);
      }
      const m = pushMsg(v._id, 'inbound', 'customer', b.text);
      m.meta = { simulated: true };
      v.unread += 1;
      // Ada "thinks" for a moment so the typing indicator is visible.
      if (v.mode === 'ai' && db.business.agent.enabled) {
        const convId = v._id;
        setTimeout(() => {
          const still = db.conversations.find((x) => x._id === convId);
          if (!still || still.mode !== 'ai') return;
          const reply = `Hi ${c.name?.split(' ')[0] || 'there'}! Thanks for reaching out to ${db.business.name}. (This is a demo reply.)`;
          if (db.business.agent.requireApproval) {
            pushMsg(convId, 'outbound', 'ai', reply, 'draft');
            still.mode = 'human';
            still.handoffReason = 'Draft reply waiting for your approval';
          } else {
            pushMsg(convId, 'outbound', 'ai', reply);
          }
        }, 2500);
      }
      return { conversationId: v._id };
    },
  ],

  [
    'GET',
    /^\/customers$/,
    (_, __, q) => {
      const term = (q.get('q') || '').toLowerCase();
      return db.customers.filter(
        (c) => !term || `${c.name} ${c.phone} ${c.facts.map((f) => f.value).join(' ')}`.toLowerCase().includes(term)
      );
    },
  ],
  [
    'GET',
    /^\/customers\/([^/]+)$/,
    ([cid]) => {
      const c = customer(cid) || notFound();
      return {
        customer: c,
        orders: db.orders
          .filter((o) => o.customerId === cid)
          .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt)),
        conversations: db.conversations
          .filter((v) => v.customerId === cid)
          .map(convView)
          .map(({ _id, channel, mode, lastMessageAt }) => ({ _id, channel, mode, lastMessageAt })),
      };
    },
  ],
  [
    'PATCH',
    /^\/customers\/([^/]+)$/,
    ([cid], b) => {
      const c = customer(cid) || notFound();
      if (b.notes !== undefined) c.notes = b.notes;
      if (b.removeFacts) c.facts = c.facts.filter((f) => !b.removeFacts.includes(f.key));
      for (const f of b.setFacts || []) {
        const key = f.key.trim().replace(/\s+/g, '_');
        c.facts = [...c.facts.filter((x) => x.key !== key), { key, value: f.value }];
      }
      return c;
    },
  ],

  ['GET', /^\/products$/, () => db.products],
  [
    'POST',
    /^\/products$/,
    (_, b) => {
      const p = { ...b, _id: id('p') };
      db.products.push(p);
      return p;
    },
  ],
  [
    'PATCH',
    /^\/products\/([^/]+)$/,
    ([pid], b) => {
      const p = db.products.find((x) => x._id === pid) || notFound();
      Object.assign(p, b, { _id: pid });
      return p;
    },
  ],

  ['GET', /^\/delivery-zones$/, () => db.deliveryZones],
  [
    'POST',
    /^\/delivery-zones$/,
    (_, b) => {
      const z = { ordersLast30: 0, active: true, ...b, _id: id('z') };
      db.deliveryZones.push(z);
      return z;
    },
  ],
  [
    'PATCH',
    /^\/delivery-zones\/([^/]+)$/,
    ([zid], b) => {
      const z = db.deliveryZones.find((x) => x._id === zid) || notFound();
      Object.assign(z, b, { _id: zid });
      return z;
    },
  ],
  [
    'DELETE',
    /^\/delivery-zones\/([^/]+)$/,
    ([zid]) => {
      db.deliveryZones = db.deliveryZones.filter((x) => x._id !== zid);
      return { ok: true };
    },
  ],

  [
    'GET',
    /^\/orders$/,
    (_, __, q) => db.orders.filter((o) => !q.get('status') || o.status === q.get('status')).map(orderView),
  ],
  [
    'GET',
    /^\/stats$/,
    (_, __, q) => {
      const days = Number(q.get('days')) === 14 ? 14 : 7;
      const sorted = [...db.briefs].sort((a, b) => a.date.localeCompare(b.date));
      const totals = (list) => {
        const t = {
          revenue: 0,
          ordersPaid: 0,
          conversations: 0,
          newCustomers: 0,
          aiReplies: 0,
          humanReplies: 0,
          pendingValue: 0,
          pendingCount: 0,
          series: [],
        };
        for (const b of list) {
          const s = b.stats || {};
          const pending = s.pendingPayments || {};
          t.revenue += s.revenue || 0;
          t.ordersPaid += s.ordersPaid || 0;
          t.conversations += s.conversations || 0;
          t.newCustomers += s.newCustomers || 0;
          t.aiReplies += s.aiReplies || 0;
          t.humanReplies += s.humanReplies || 0;
          t.series.push({ date: b.date, paid: s.revenue || 0, unpaid: pending.value || 0 });
        }
        const latest = list.at(-1)?.stats?.pendingPayments;
        if (latest) {
          t.pendingCount = latest.count || 0;
          t.pendingValue = latest.value || 0;
        }
        return t;
      };
      return {
        days,
        current: totals(sorted.slice(-days)),
        previous: totals(sorted.slice(-days * 2, -days)),
      };
    },
  ],

  ['GET', /^\/briefs$/, () => db.briefs],
  [
    'POST',
    /^\/briefs\/generate$/,
    async () => {
      await new Promise((r) => setTimeout(r, 1200));
      const b = clone(db.briefs[0]);
      b._id = id('b');
      b.summary = `(Regenerated just now) ${b.summary}`;
      db.briefs[0] = b;
      return b;
    },
  ],
  [
    'POST',
    /^\/briefs\/[^/]+\/whatsapp$/,
    async () => {
      await new Promise((r) => setTimeout(r, 500));
      return { sent: true, template: 'money_brief' };
    },
  ],
  ['POST', /^\/campaigns\/birthday\/run$/, () => ({ businesses: 1, sent: 0, skipped: 0, failed: 0 })],

  ['GET', /^\/business$/, () => db.business],
  // ── Channel connections (the real server talks to Meta here; the demo just pretends) ──
  ['GET', /^\/channels\/meta-config$/, () => ({ demo: true })],
  [
    'POST',
    /^\/channels\/whatsapp\/(connect|retry|refresh)$/,
    () => {
      const biz = db.business;
      biz.channels.whatsapp = {
        ...biz.channels.whatsapp,
        enabled: true,
        status: 'connected',
        hasToken: true,
        phoneNumberId: biz.channels.whatsapp.phoneNumberId || '109876543210',
        businessAccountId: biz.channels.whatsapp.businessAccountId || '204060801234',
        displayPhone: biz.channels.whatsapp.displayPhone || '+234 801 234 5678',
        verifiedName: biz.name,
        quality: 'high',
        lastError: undefined,
        connectedAt: new Date().toISOString(),
      };
      return biz;
    },
  ],
  ['GET', /^\/channels\/whatsapp\/pin$/, () => ({ pin: '482913' })],
  ['POST', /^\/channels\/whatsapp\/test$/, () => ({ ok: true })],
  [
    'POST',
    /^\/channels\/whatsapp\/disconnect$/,
    () => {
      db.business.channels.whatsapp = { enabled: false, status: 'disconnected', hasToken: false };
      return db.business;
    },
  ],
  [
    'POST',
    /^\/channels\/meta\/connect$/,
    () => {
      db.business.meta = { hasFacebookLogin: true };
      return { pages: demoPages() };
    },
  ],
  ['GET', /^\/channels\/meta\/pages$/, () => ({ pages: demoPages() })],
  [
    'POST',
    /^\/channels\/meta\/select$/,
    (_, b) => {
      const biz = db.business;
      const page = demoPages().find((p) => p.id === b.pageId);
      if (!page) throw Object.assign(new Error('Choose a Facebook Page.'), { status: 400 });
      const at = new Date().toISOString();
      if (b.messenger !== false)
        biz.channels.messenger = {
          enabled: true,
          hasToken: true,
          pageId: page.id,
          pageName: page.name,
          connectedAt: at,
        };
      if (b.instagram !== false && page.instagram) {
        biz.channels.instagram = {
          enabled: true,
          hasToken: true,
          igUserId: page.instagram.id,
          username: page.instagram.username,
          pageId: page.id,
          connectedVia: 'facebook',
          status: 'connected',
          connectedAt: at,
        };
      }
      return biz;
    },
  ],
  [
    'POST',
    /^\/channels\/instagram\/check$/,
    () => {
      db.business.channels.instagram.status = 'connected';
      return db.business;
    },
  ],
  // The real server returns TikTok's login URL; the demo connects straight away.
  [
    'POST',
    /^\/channels\/tiktok\/start$/,
    () => {
      db.business.channels.tiktok = {
        enabled: true,
        hasToken: true,
        status: 'connected',
        businessId: 'tt_demo',
        username: 'adascloset.ng',
        displayName: db.business.name,
        connectedAt: new Date().toISOString(),
      };
      return { url: null, business: db.business };
    },
  ],
  [
    'POST',
    /^\/channels\/(messenger|instagram|tiktok)\/disconnect$/,
    ([ch]) => {
      db.business.channels[ch] = { enabled: false, hasToken: false };
      return db.business;
    },
  ],
  [
    'PATCH',
    /^\/business$/,
    (_, b) => {
      const biz = db.business;
      if (b.name) {
        biz.name = b.name;
        db.businesses[0].name = b.name;
      }
      if (b.currency) biz.currency = b.currency;
      if (b.timezone) biz.timezone = b.timezone;
      if (b.ownerWhatsApp !== undefined) biz.ownerWhatsApp = b.ownerWhatsApp;
      if (b.briefTemplateName !== undefined) biz.briefTemplateName = b.briefTemplateName;
      if (b.logo !== undefined) {
        biz.logo = b.logo || undefined;
        db.businesses[0].logo = biz.logo;
      }
      Object.assign(biz.agent, b.agent);
      for (const ch of ['whatsapp', 'instagram', 'messenger', 'tiktok']) {
        const { accessToken, ...rest } = b.channels?.[ch] || {};
        Object.assign((biz.channels[ch] ||= {}), rest, accessToken ? { hasToken: true } : {});
      }
      if (b.paystack) {
        biz.paystack.callbackUrl = b.paystack.callbackUrl;
        if (b.paystack.secretKey) biz.paystack.hasKey = true;
      }
      if (b.bankTransfer) biz.bankTransfer = { ...biz.bankTransfer, ...b.bankTransfer };
      return biz;
    },
  ],
];

/** Mock replacement for the real request(): same signature, same error shape. */
export async function mockRequest(path, { method = 'GET', body } = {}) {
  await new Promise((r) => setTimeout(r, 150)); // feel like a network
  const [pathname, search = ''] = path.split('?');
  const q = new URLSearchParams(search);
  for (const [m, re, handler] of routes) {
    const match = m === method && pathname.match(re);
    if (match) return clone(await handler(match.slice(1), body || {}, q));
  }
  notFound();
}
