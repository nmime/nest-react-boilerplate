import { Search } from 'lucide-react';
import { useEffect, useEffectEvent, useState } from 'react';
import { cn } from './cn';
import { Input } from './input';

const pauseMs = 250;

export interface SearchFieldProps {
  label: string;
  /** The search that is applied now, usually from the URL. */
  value: string;
  onSearch: (value: string) => void;
  className?: string;
}

/** Applies the search after a short pause in typing, or at once with Enter. */
export function SearchField({ label, value, onSearch, className }: SearchFieldProps) {
  const [text, setText] = useState(value);
  // What this field asked for last. Another value comes from a link or the history and replaces the text.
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
  const apply = () => {
    if (wanted === asked) return;
    setAsked(wanted);
    onSearch(wanted);
  };
  const applyLater = useEffectEvent(apply);
  useEffect(() => {
    const timer = setTimeout(() => applyLater(), pauseMs);
    return () => clearTimeout(timer);
  }, [wanted]);

  return (
    <div className={cn('relative w-full sm:max-w-xs', className)}>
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
        onKeyDown={(event) => event.key === 'Enter' && apply()}
        className="pl-9"
      />
    </div>
  );
}
