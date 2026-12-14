import { useDocumentTitle } from '../lib/useDocumentTitle';
import { usePageFocus } from '../lib/usePageFocus';

/** Pages without a design yet: just the title and subtitle, laid out like every other page. */
export default function PagePlaceholder({ title, hint }) {
  useDocumentTitle(title);
  const headingRef = usePageFocus();
  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-y-auto bg-bg">
      <header className="page-wrap px-4 pt-6 pb-16 sm:px-6 lg:px-8">
        <h1 ref={headingRef} tabIndex={-1} className="text-heading font-bold tracking-tight text-primary outline-none">
          {title}
        </h1>
        {hint && <p className="mt-0.5 text-meta text-tertiary">{hint}</p>}
      </header>
    </div>
  );
}
