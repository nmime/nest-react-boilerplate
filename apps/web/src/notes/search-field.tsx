import { Input } from '@app/ui';
import { Search } from 'lucide-react';
import { useEffect, useState } from 'react';

const pauseMs = 250;

interface SearchFieldProps {
  label: string;
  /** The search that is applied now, from the URL. */
  value: string;
  onSearch: (value: string) => void;
}

/** Applies the search after a short pause in typing. */
export function SearchField({ label, value, onSearch }: SearchFieldProps) {
  const [text, setText] = useState(value);
  // What this field asked for last. Another value in the URL comes from a link or the history and replaces the text.
  const [asked, setAsked] = useState(value);
  const [applied, setApplied] = useState(value);
  if (value !== applied) {
    setApplied(value);
    if (value !== asked) {
      setAsked(value);
      setText(value);
    }
  }

  const wanted = text.trim();
  useEffect(() => {
    if (wanted === asked) return;
    const timer = setTimeout(() => {
      setAsked(wanted);
      onSearch(wanted);
    }, pauseMs);
    return () => clearTimeout(timer);
  }, [wanted, asked, onSearch]);

  return (
    <div className="relative w-full sm:max-w-xs">
      <Search
        aria-hidden
        className="pointer-events-none absolute top-3.5 left-3 size-4 text-muted-foreground sm:top-2.5"
      />
      <Input
        type="search"
        aria-label={label}
        placeholder={label}
        value={text}
        maxLength={100}
        onChange={(event) => setText(event.target.value)}
        className="pl-9"
      />
    </div>
  );
}
