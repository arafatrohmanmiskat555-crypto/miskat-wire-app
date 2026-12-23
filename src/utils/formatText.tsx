import React from 'react';

const TOKEN_PATTERN = /(\*[^*\n]+\*|_[^_\n]+_|~[^~\n]+~|`[^`\n]+`|@[a-zA-Z0-9_.\u0980-\u09FF]+)/g;

export function renderFormattedMessageText(text: string): React.ReactNode {
  if (!text) return null;
  const parts = text.split(TOKEN_PATTERN);

  return parts.map((part, idx) => {
    if (!part) return null;
    if (part.startsWith('*') && part.endsWith('*') && part.length > 2) {
      return (
        <strong key={idx} className="font-bold">
          {part.slice(1, -1)}
        </strong>
      );
    }
    if (part.startsWith('_') && part.endsWith('_') && part.length > 2) {
      return (
        <em key={idx} className="italic">
          {part.slice(1, -1)}
        </em>
      );
    }
    if (part.startsWith('~') && part.endsWith('~') && part.length > 2) {
      return (
        <del key={idx} className="line-through opacity-85">
          {part.slice(1, -1)}
        </del>
      );
    }
    if (part.startsWith('`') && part.endsWith('`') && part.length > 2) {
      return (
        <code
          key={idx}
          className="px-1.5 py-0.5 rounded bg-black/15 dark:bg-white/15 font-mono text-[0.85em]"
        >
          {part.slice(1, -1)}
        </code>
      );
    }
    if (part.startsWith('@') && part.length > 1) {
      return (
        <span key={idx} className="font-semibold underline decoration-dotted">
          {part}
        </span>
      );
    }
    return <React.Fragment key={idx}>{part}</React.Fragment>;
  });
}
