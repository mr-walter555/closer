import { Link } from 'react-router-dom';
import { EmptyState } from './ui';
import { useDocumentTitle } from '../lib/useDocumentTitle';
import { usePageFocus } from '../lib/usePageFocus';

/** Calm stand-in for pages that are being redesigned, so routes never render blank. */
export default function PagePlaceholder({ title, icon, hint }) {
  useDocumentTitle(title);
  const headingRef = usePageFocus();
  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-y-auto bg-surface">
      {/* Title anchored next to the sidebar, like every other page. */}
      <header className="w-full px-4 pt-8 sm:px-8 lg:px-12">
        <h1 ref={headingRef} tabIndex={-1} className="text-heading font-semibold outline-none">
          {title}
        </h1>
      </header>
      <div className="grid w-full flex-1 place-items-center px-4 pb-24 sm:px-8">
        <EmptyState
          icon={icon}
          title={`${title} is being redesigned`}
          hint={hint}
          action={
            <Link to="/inbox" className="btn-secondary">
              Go to Inbox
            </Link>
          }
        />
      </div>
    </div>
  );
}
