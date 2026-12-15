import { Router } from 'express';
import { Business, Order } from '../models/index.js';
import { loadBusiness, requireUser } from '../middleware/auth.js';
import { HttpError } from '../utils/http.js';
import { handleInbound } from '../services/inbox.js';
import { markOrderPaid } from '../services/orders.js';
import { formatMoney } from '../utils/money.js';

/** Test the full flow without Meta or Paystack. Mounted only when the simulator is enabled. */
export const dev = Router();

// Pretend a customer sent a message.
dev.post('/simulate', requireUser, loadBusiness, async (req, res) => {
  const { channel = 'whatsapp', from = '2348000000001', name = 'Test Customer', text } = req.body || {};
  if (!['whatsapp', 'instagram', 'messenger', 'tiktok'].includes(channel))
    throw new HttpError(400, 'channel must be whatsapp, instagram, messenger or tiktok');
  if (!text) throw new HttpError(400, 'text is required');
  const business = await Business.findById(req.business._id);
  const result = await handleInbound({
    business,
    channel,
    externalUserId: String(from),
    name,
    text,
    externalId: `sim_${Date.now()}_${Math.random()}`,
  });
  res.status(201).json({ conversationId: result.conversation._id, messageId: result.message._id });
});

// Fake checkout page used when no Paystack key is set.
dev.get('/pay/:reference', async (req, res) => {
  const order = await Order.findOne({ paymentReference: req.params.reference });
  if (!order) return res.status(404).send('Order not found');
  if (req.query.confirm === '1') {
    await markOrderPaid(order.paymentReference);
    return res.send(
      page(
        `<h2>Payment simulated ✅</h2><p>${order.paymentReference} is now marked as paid. You can close this tab.</p>`
      )
    );
  }
  const items = order.items.map((i) => `<li>${i.quantity} × ${escapeHtml(i.name)}</li>`).join('');
  res.send(
    page(`<h2>Test checkout</h2><p>No Paystack key is configured, so this page simulates payment.</p>
      <ul>${items}</ul><p><strong>Total: ${formatMoney(order.total, order.currency)}</strong></p>
      <p>Status: ${order.status}</p>
      ${order.status === 'pending_payment' ? `<a class="btn" href="?confirm=1">Simulate successful payment</a>` : ''}`)
  );
});

const escapeHtml = (s = '') =>
  s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const page = (body) =>
  `<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><title>Closer test checkout</title>
  <style>body{font-family:system-ui;max-width:420px;margin:40px auto;padding:0 16px;color:#111}.btn{display:inline-block;background:#0a7c4a;color:#fff;padding:12px 18px;border-radius:10px;text-decoration:none}</style>${body}`;
