import { useEffect, useState } from 'react';
import { useApi } from '../../lib/api';
import { useFetch } from '../../lib/hooks';
import { Button, EmptyState, Modal, Skeleton } from '../../components/ui';
import { toast } from '../../components/Toast';
import { renderTemplateBody } from './helpers';

/** Pick an approved WhatsApp template and fill its variables. Works even after the 24h window closed. */
export default function TemplateModal({ conversationId, onClose, onDone }) {
  const api = useApi();
  const { data, error, loading } = useFetch('/channels/whatsapp/templates');
  const templates = data?.templates || [];
  const [key, setKey] = useState('');
  const [params, setParams] = useState([]);
  const [busy, setBusy] = useState(false);

  const selected = templates.find((t) => `${t.name}|${t.language}` === key) || templates[0];
  const selectedKey = selected ? `${selected.name}|${selected.language}` : '';
  const variableCount = selected?.variables || 0;

  useEffect(() => {
    setParams(Array.from({ length: variableCount }, () => ''));
  }, [selectedKey, variableCount]);

  const missing = params.some((p) => !p.trim());

  const submit = async () => {
    if (!selected || missing) return;
    setBusy(true);
    try {
      await api(`/conversations/${conversationId}/template`, {
        method: 'POST',
        body: {
          name: selected.name,
          language: selected.language,
          bodyParams: params,
          body: renderTemplateBody(selected.body, params),
        },
      });
      onDone?.();
    } catch (e) {
      toast.error(`Couldn't send the template. ${e.message}`);
      setBusy(false);
    }
  };

  return (
    <Modal
      title="Send a WhatsApp template"
      onClose={onClose}
      footer={
        templates.length > 0 && (
          <>
            {selected && <div className="text-caption text-tertiary">Approved template · {selected.language}</div>}
            <div className="flex gap-2">
              <Button variant="tertiary" onClick={onClose}>
                Cancel
              </Button>
              <Button variant="primary" loading={busy} disabled={!selected || missing} onClick={submit}>
                Send template
              </Button>
            </div>
          </>
        )
      }
    >
      {loading && (
        <div className="space-y-3" role="status" aria-label="Loading templates">
          <Skeleton className="h-10" />
          <Skeleton className="h-24" />
        </div>
      )}

      {error && !loading && <EmptyState size="sm" title="Couldn't load templates" hint={error.message} />}

      {!loading && !error && !templates.length && (
        <EmptyState
          size="sm"
          title="No approved templates yet"
          hint="Create and get a message template approved in Meta Business Suite, then it will show up here."
        />
      )}

      {templates.length > 0 && selected && (
        <div className="space-y-4">
          <div>
            <label htmlFor="template-pick" className="mb-1.5 block text-meta font-medium text-primary">
              Template
            </label>
            <select
              id="template-pick"
              value={selectedKey}
              onChange={(e) => setKey(e.target.value)}
              className="h-10 w-full rounded-control border border-border-strong bg-surface px-3 text-meta text-primary"
            >
              {templates.map((t) => (
                <option key={`${t.name}|${t.language}`} value={`${t.name}|${t.language}`}>
                  {t.name} · {t.language}
                </option>
              ))}
            </select>
          </div>

          {variableCount > 0 && (
            <div className="space-y-2">
              {Array.from({ length: variableCount }, (_, i) => (
                <div key={i}>
                  <label htmlFor={`template-var-${i}`} className="mb-1 block text-caption font-medium text-secondary">
                    Variable {`{{${i + 1}}}`}
                  </label>
                  <input
                    id={`template-var-${i}`}
                    value={params[i] || ''}
                    onChange={(e) => setParams((p) => p.map((v, idx) => (idx === i ? e.target.value : v)))}
                    placeholder={`Value for {{${i + 1}}}`}
                    className="h-10 w-full rounded-control border border-border-strong bg-surface px-3 text-meta text-primary"
                  />
                </div>
              ))}
            </div>
          )}

          <div className="rounded-control border border-border bg-bg p-3">
            <div className="mb-1 text-caption font-semibold text-tertiary">Preview</div>
            <p className="break-words whitespace-pre-wrap text-meta text-primary">
              {renderTemplateBody(selected.body, params) || '(no body text)'}
            </p>
          </div>
        </div>
      )}
    </Modal>
  );
}
