import { useState } from 'react';
import { businessStore, useApi } from '../lib/api';
import { Button, Field } from '../components/ui';

export default function Onboarding({ onCreated }) {
  const api = useApi();
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const b = await api('/businesses', { method: 'POST', body: { name } });
      businessStore.set(b._id);
      onCreated();
    } catch (err) {
      setError(`Couldn't create your business. ${err.message}`);
      setBusy(false);
    }
  };

  return (
    <main className="grid h-full place-items-center bg-bg p-6">
      <form onSubmit={submit} className="card w-full max-w-md p-8">
        <div className="mb-6 grid h-10 w-10 place-items-center rounded-control bg-accent text-body-lg font-semibold text-on-accent" aria-hidden="true">
          C
        </div>
        <h1 className="text-heading font-semibold">Set up your business</h1>
        <p className="mb-8 mt-2 text-body text-secondary">Your AI agent sells on behalf of this business. You'll connect WhatsApp and Instagram next.</p>
        <Field label="Business name" error={error}>
          <input autoFocus className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Ada's Bags" required />
        </Field>
        <Button type="submit" variant="primary" size="lg" loading={busy} disabled={!name.trim()} className="mt-6 w-full">
          Create business
        </Button>
      </form>
    </main>
  );
}
