import { Business, Conversation, Customer, DeliveryZone, Order, Product } from '../models/index.js';
import { HttpError } from '../utils/http.js';
import { formatMoney, toMinor } from '../utils/money.js';
import { config } from '../config.js';
import { customerEmail, initializePayment, newReference } from './paystack.js';
import { addSystemNote, sendOutbound } from './messaging.js';
import { publishEvent } from './events.js';
import { moduleLogger } from '../logger.js';

const log = moduleLogger('orders');

export async function paystackKeyFor(businessId) {
  const b = await Business.findById(businessId).select('+paystack.secretKey');
  return b?.paystack?.secretKey || config.paystackSecretKey;
}

/**
 * Price a basket from catalog lines. Pure, so the discount + delivery maths is unit-tested.
 * The delivery fee is added after the discount and is never discounted.
 */
export function priceOrder({
  lines,
  discountPercent = 0,
  maxDiscountPercent = 100,
  deliveryFee = 0,
  currency = 'NGN',
  maxTotal,
}) {
  const subtotal = lines.reduce((s, l) => s + l.unitPrice * l.quantity, 0);
  const discountPct = Math.min(Math.max(Number(discountPercent) || 0, 0), maxDiscountPercent);
  const discount = Math.round((subtotal * discountPct) / 100);
  const fee = Math.max(0, Math.round(Number(deliveryFee) || 0));
  const total = subtotal - discount + fee;
  if (toMinor(total) < 100) throw new HttpError(400, 'Order total is too small to charge');
  if (maxTotal != null && total > maxTotal) {
    const err = new HttpError(
      409,
      `Order total is ${formatMoney(total, currency)}, over the ${formatMoney(maxTotal, currency)} handoff limit`
    );
    err.code = 'BIG_ORDER';
    throw err;
  }
  return { subtotal, discount, deliveryFee: fee, total };
}

/**
 * Build an order from catalog items and create a Paystack link.
 * items: [{ productId, quantity }]. Prices always come from the catalog, never from the AI.
 */
export async function createPaymentRequest({
  business,
  customer,
  conversation,
  items,
  discountPercent = 0,
  deliveryZoneId,
  maxTotal,
  note,
  createdBy = 'ai',
}) {
  if (!items?.length) throw new HttpError(400, 'At least one item is required');
  const maxDiscount = createdBy === 'ai' ? business.agent?.maxDiscountPercent || 0 : 100;
  const currency = business.currency || 'NGN';

  const lines = [];
  for (const { productId, quantity = 1 } of items) {
    const product = await Product.findOne({ _id: productId, business: business._id, active: true }).catch(() => null);
    if (!product) throw new HttpError(400, `Product ${productId} not found`);
    const qty = Math.max(1, Math.floor(Number(quantity) || 1));
    if (product.stock !== null && product.stock !== undefined && product.stock < qty) {
      throw new HttpError(400, `Only ${product.stock} of "${product.name}" left in stock`);
    }
    lines.push({ product: product._id, name: product.name, unitPrice: product.price, quantity: qty });
  }

  const zone = deliveryZoneId
    ? await DeliveryZone.findOne({ _id: deliveryZoneId, business: business._id, active: true }).catch(() => null)
    : null;
  if (deliveryZoneId && !zone) throw new HttpError(400, 'Delivery zone not found or switched off');

  const { subtotal, discount, deliveryFee, total } = priceOrder({
    lines,
    discountPercent,
    maxDiscountPercent: maxDiscount,
    deliveryFee: zone?.fee || 0,
    currency,
    maxTotal,
  });

  const reference = newReference();
  const bank = business.bankTransfer || {};
  const hasBankDetails = Boolean(bank.bankName?.trim() && bank.accountName?.trim() && bank.accountNumber?.trim());
  const paymentMethod = hasBankDetails ? 'bank_transfer' : 'paystack';
  let paymentUrl;
  if (paymentMethod === 'paystack') {
    const secretKey = await paystackKeyFor(business._id);
    const payment = await initializePayment({
      secretKey,
      email: customerEmail(customer),
      amount: total,
      currency,
      reference,
      callbackUrl: business.paystack?.callbackUrl,
      metadata: {
        businessId: String(business._id),
        customerId: String(customer._id),
        conversationId: conversation ? String(conversation._id) : undefined,
      },
    });
    paymentUrl = payment.url;
  }

  const order = await Order.create({
    business: business._id,
    customer: customer._id,
    conversation: conversation?._id,
    items: lines,
    subtotal,
    discount,
    deliveryFee,
    deliveryZone: zone?._id,
    deliveryZoneName: zone?.name,
    total,
    currency,
    paymentMethod,
    paymentReference: reference,
    paymentUrl,
    ...(paymentMethod === 'bank_transfer' && {
      bankTransfer: { bankName: bank.bankName, accountName: bank.accountName, accountNumber: bank.accountNumber },
    }),
    createdBy,
    note: note ? String(note).slice(0, 2000) : undefined,
  });

  if (conversation) {
    await addSystemNote(
      conversation,
      `${paymentMethod === 'bank_transfer' ? 'Bank transfer requested' : 'Payment link created'}: ${formatMoney(total, order.currency)} (${reference})`,
      { orderId: order._id }
    );
  }
  publishEvent(business._id, {
    type: 'order',
    id: String(order._id),
    conversationId: conversation?._id ? String(conversation._id) : undefined,
  });
  return order;
}

/**
 * Mark an order paid (idempotent, safe under concurrency). Called from the Paystack webhook after
 * verification, the team's "mark paid" button, or the dev payment page. Sends the customer a
 * confirmation if the window is open.
 *
 * The status change is a single conditional update, so when Paystack retries or two calls race,
 * exactly one call wins and runs the side effects (spend, stock, note, confirmation).
 */
const SETTLED = ['paid', 'fulfilled'];

export async function markOrderPaid(reference, { paidAmountMinor, confirmedBy } = {}) {
  const current = await Order.findOne({ paymentReference: reference });
  if (!current) return null;
  if (SETTLED.includes(current.status)) return current;

  const unsettled = { paymentReference: reference, status: { $nin: SETTLED } };
  if (paidAmountMinor !== undefined && Number(paidAmountMinor) < toMinor(current.total)) {
    const failed = await Order.findOneAndUpdate(
      unsettled,
      { $set: { status: 'failed', note: `Underpaid: received ${paidAmountMinor} minor units` } },
      { returnDocument: 'after' }
    );
    return failed || Order.findOne({ paymentReference: reference });
  }

  const now = new Date();
  const order = await Order.findOneAndUpdate(
    unsettled,
    {
      $set: {
        status: 'paid',
        paidAt: now,
        ...(confirmedBy ? { paymentConfirmedBy: String(confirmedBy), paymentConfirmedAt: now } : {}),
      },
    },
    { returnDocument: 'after' }
  );
  // Another call marked it paid first; it has already done the follow-up work.
  if (!order) return Order.findOne({ paymentReference: reference });

  await Customer.updateOne({ _id: order.customer }, { $inc: { totalSpent: order.total, ordersCount: 1 } });
  // Take paid items out of stock, never below zero. If two buyers paid for the last one, the money
  // is in either way: record the shortfall for the team instead of storing negative stock.
  const shortages = [];
  for (const line of order.items) {
    if (!line.product) continue;
    const taken = await Product.updateOne(
      { _id: line.product, stock: { $gte: line.quantity } },
      { $inc: { stock: -line.quantity } }
    );
    if (taken.modifiedCount) continue;
    const before = await Product.findOneAndUpdate({ _id: line.product, stock: { $ne: null } }, { $set: { stock: 0 } });
    if (before)
      shortages.push(`ordered ${line.quantity} × ${line.name}, only ${Math.max(0, before.stock || 0)} was left`);
  }
  if (shortages.length) log.warn({ reference, shortages }, 'stock short for a paid order');
  publishEvent(order.business, {
    type: 'order',
    id: String(order._id),
    conversationId: order.conversation ? String(order.conversation) : undefined,
  });
  publishEvent(order.business, { type: 'product' });

  if (order.conversation) {
    const conversation = await Conversation.findById(order.conversation);
    if (conversation) {
      await addSystemNote(
        conversation,
        `Payment received: ${formatMoney(order.total, order.currency)} (${reference})`,
        { orderId: order._id }
      );
      if (shortages.length) {
        await addSystemNote(
          conversation,
          `Stock short for ${reference}: ${shortages.join('; ')}. Check before delivery.`,
          { orderId: order._id }
        );
      }
      const itemsText = order.items.map((i) => `${i.quantity} x ${i.name}`).join(', ');
      await sendOutbound({
        conversationId: conversation._id,
        sender: confirmedBy ? 'agent' : 'ai',
        agentId: confirmedBy,
        type: 'payment_confirmation',
        text: `Payment received, thank you! 🎉\nOrder ${reference}: ${itemsText}\nTotal: ${formatMoney(order.total, order.currency)}\nWe'll be in touch about delivery shortly.`,
      }).catch((err) => log.warn({ err, reference }, 'payment confirmation not sent'));
    }
  }
  return order;
}
