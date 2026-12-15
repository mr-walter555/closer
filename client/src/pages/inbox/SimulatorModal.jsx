import { useId, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useApi } from '../../lib/api';
import { Button, Field, Modal } from '../../components/ui';
import { ChannelLogo } from '../../components/ChannelBadge';
import { Label } from '@/components/shadcn/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/shadcn/select';

/** Dev/demo only: pretend to be a customer messaging the business. */
export default function SimulatorModal({ onClose, onSent, viewSearch }) {
  const api = useApi();
  const navigate = useNavigate();
  const [form, setForm] = useState({ channel: 'whatsapp', from: '2348012345678', name: 'Test Customer', text: '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const channelId = useId();

  const send = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const r = await api('/dev/simulate', { method: 'POST', body: form });
      onSent();
      onClose();
      navigate(`/inbox/${r.conversationId}${viewSearch}`);
    } catch (err) {
      setError(
        err.status === 404
          ? 'The test tool is turned off on this server. Set ENABLE_SIMULATOR=true to use it.'
          : `Couldn't send the test message. ${err.message}`
      );
      setBusy(false);
    }
  };

  return (
    <Modal title="Test as a customer" onClose={onClose}>
      <form onSubmit={send} className="space-y-5">
        <p className="text-body text-secondary">
          Send a message as if you were a customer. It shows up in the inbox like a real one.
        </p>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <Label htmlFor={channelId} className="mb-2">
              Channel
            </Label>
            <Select value={form.channel} onValueChange={(channel) => setForm({ ...form, channel })}>
              <SelectTrigger id={channelId} className="w-full border-border-strong bg-surface">
                <SelectValue />
              </SelectTrigger>
              <SelectContent className="border-border">
                <SelectItem value="whatsapp" className="focus:bg-surface-active">
                  <ChannelLogo channel="whatsapp" size={14} /> WhatsApp
                </SelectItem>
                <SelectItem value="instagram" className="focus:bg-surface-active">
                  <ChannelLogo channel="instagram" size={14} /> Instagram
                </SelectItem>
                <SelectItem value="messenger" className="focus:bg-surface-active">
                  <ChannelLogo channel="messenger" size={14} /> Messenger
                </SelectItem>
                <SelectItem value="tiktok" className="focus:bg-surface-active">
                  <ChannelLogo channel="tiktok" size={14} /> TikTok
                </SelectItem>
              </SelectContent>
            </Select>
          </div>
          <Field
            label={
              {
                whatsapp: 'Phone number',
                instagram: 'Instagram ID',
                messenger: 'Messenger ID',
                tiktok: 'TikTok user ID',
              }[form.channel]
            }
          >
            <input
              className="input"
              value={form.from}
              onChange={(e) => setForm({ ...form, from: e.target.value })}
              placeholder={
                {
                  whatsapp: '2348012345678',
                  instagram: '17841400000001',
                  messenger: '24680135791113',
                  tiktok: 'tt_user_1',
                }[form.channel]
              }
              required
            />
          </Field>
        </div>
        <Field label="Customer name">
          <input
            className="input"
            value={form.name}
            onChange={(e) => setForm({ ...form, name: e.target.value })}
            placeholder="e.g. Chioma Obi"
          />
        </Field>
        <Field label="Message" error={error}>
          <textarea
            autoFocus
            className="input resize-none"
            rows={3}
            value={form.text}
            onChange={(e) => setForm({ ...form, text: e.target.value })}
            placeholder="Hi, is this still available?"
            required
          />
        </Field>
        <div className="flex justify-end gap-2 pt-1">
          <Button variant="tertiary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" variant="primary" loading={busy} disabled={!form.text.trim()}>
            Send message
          </Button>
        </div>
      </form>
    </Modal>
  );
}
