import { clsx } from 'clsx';
import { extendTailwindMerge } from 'tailwind-merge';

// Teach tailwind-merge our custom type scale (styles/tokens.css), otherwise it
// mistakes `text-body` for a colour and drops it when merged with `text-primary`.
const twMerge = extendTailwindMerge({
  extend: {
    classGroups: {
      'font-size': [{ text: ['caption', 'meta', 'body', 'body-lg', 'title', 'heading', 'display'] }],
    },
  },
});

/** Merge class names, letting later Tailwind classes override earlier conflicting ones. */
export function cn(...inputs) {
  return twMerge(clsx(inputs));
}
