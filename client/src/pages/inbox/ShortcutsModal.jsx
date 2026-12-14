import { Modal } from '../../components/ui';

const SHORTCUTS = [
  ['J', 'Next conversation'],
  ['K', 'Previous conversation'],
  ['R', 'Reply'],
  ['T', 'Take over / hand back to AI'],
  ['E', 'Close conversation'],
  ['/', 'Search'],
  ['Ctrl K', 'Search chats from anywhere'],
  ['Esc', 'Leave text box or close menu'],
  ['?', 'Show shortcuts'],
];

export default function ShortcutsModal({ onClose }) {
  return (
    <Modal title="Keyboard shortcuts" onClose={onClose} width="max-w-sm">
      <dl className="-my-2 divide-y divide-border-subtle">
        {SHORTCUTS.map(([key, label]) => (
          <div key={key} className="flex items-center justify-between py-2 text-body">
            <dt className="text-secondary">{label}</dt>
            <dd>
              <kbd className="kbd">{key}</kbd>
            </dd>
          </div>
        ))}
      </dl>
    </Modal>
  );
}
