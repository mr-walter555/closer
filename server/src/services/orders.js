import { Business, Conversation, Customer, Order, Product } from '../models/index.js';
import { HttpError } from '../utils/http.js';
import { formatMoney, toMinor } from '../utils/money.js';
import { config } from '../config.js';
import { customerEmail, initializePayment, newReference } from './paystack.js';
import { addSystemNote, sendOutbound } from './messaging.js';

export async function paystackKeyFor(businessId) {
  const b = await Business.findById(businessId).select('+paystack.secretKey');
  return b?.paystack?.secretKey || config.paystackSecretKey;
}

/**
 * Build an order from catalog items and create a Paystack link.
 * items: [{ productId, quantity }]. Prices always come from the catalog, never from the AI.
 */
export async function createPaymentLink({ business, customer, conversation, items, discountPercent = 0, note, createdBy = 'ai' }) {
  if (!items?.length) throw new HttpError(400, 'At least one item is required');
  const maxDiscount = createdBy === 'ai' ? business.agent?.maxDiscountPercent || 0 : 100;
  const discountPct = Math.min(Math.max(Number(discountPercent) || 0, 0), maxDiscount);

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

  const subtotal = lines.reduce((s, l) => s + l.unitPrice * l.quantity, 0);
  const discount = Math.round((subtotal * discountPct) / 100);
  const total = subtotal - discount;
  if (toMinor(total) < 100) throw new HttpError(400, 'Order total is too small to charge');

  const reference = newReference();
  const secretKey = await paystackKeyFor(business._id);
  const payment = await initializePayment({
    secretKey,
    email: customerEmail(customer),
    amount: total,
    currency: business.currency || 'NGN',
    reference,
    callbackUrl: business.paystack?.callbackUrl,
    metadata: { businessId: String(business._id), customerId: String(customer._id), conversationId: conversation ? String(conversation._id) : undefined },
  });

  const order = await Order.create({
    business: business._id,
    customer: customer._id,
    conversation: conversation?._id,
    items: lines,
    subtotal,
    discount,
    total,
    currency: business.currency || 'NGN',
    paymentReference: reference,
    paymentUrl: payment.url,
    createdBy,
    note,
  });

  if (conversation) {
    await addSystemNote(conversation, `Payment link created: ${formatMoney(total, order.currency)} (${reference})`, { orderId: order._id });
  }
  return order;
}

/**
 * Mark an order paid (idempotent). Called from the Paystack webhook after verification,
 * or from the dev payment page. Sends the customer a confirmation if the window is open.
 */
export async function markOrderPaid(reference, { paidAmountMinor } = {}) {
  const order = await Order.findOne({ paymentReference: reference });
  if (!order) return null;
  if (order.status === 'paid' || order.status === 'fulfilled') return order;
  if (paidAmountMinor !== undefined && Number(paidAmountMinor) < toMinor(order.total)) {
    order.status = 'failed';
    order.note = `Underpaid: received ${paidAmountMinor} minor units`;
    await order.save();
    return order;
  }

  order.status = 'paid';
  order.paidAt = new Date();
  await order.save();

  await Customer.updateOne({ _id: order.customer }, { $inc: { totalSpent: order.total, ordersCount: 1 } });
  for (const line of order.items) {
    await Product.updateOne({ _id: line.product, stock: { $ne: null } }, { $inc: { stock: -line.quantity } });
  }

  if (order.conversation) {
    const conversation = await Conversation.findById(order.conversation);
    if (conversation) {
      await addSystemNote(conversation, `Payment received: ${formatMoney(order.total, order.currency)} (${reference})`, { orderId: order._id });
      const itemsText = order.items.map((i) => `${i.quantity} x ${i.name}`).join(', ');
      await sendOutbound({
        conversationId: conversation._id,
        sender: 'ai',
        type: 'payment_confirmation',
        text: `Payment received, thank you! 🎉\nOrder ${reference}: ${itemsText}\nTotal: ${formatMoney(order.total, order.currency)}\nWe'll be in touch about delivery shortly.`,
      }).catch((err) => console.warn('[orders] confirmation not sent:', err.message));
    }
  }
  return order;
}
