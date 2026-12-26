import type { MessageKey } from '@app/client';
import { type LucideIcon, Settings, StickyNote } from 'lucide-react';

/** The main navigation, in this order: sidebar on wide screens, bottom bar (five at most) on narrow ones. */
export const navigation = [
  { to: '/notes', label: 'nav.notes', icon: StickyNote },
  { to: '/settings', label: 'nav.settings', icon: Settings },
] as const satisfies readonly { to: string; label: MessageKey; icon: LucideIcon }[];
