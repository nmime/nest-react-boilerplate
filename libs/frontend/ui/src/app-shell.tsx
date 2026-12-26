import { Menu } from 'lucide-react';
import { cloneElement, useRef, useState, type HTMLAttributes, type ReactElement, type ReactNode } from 'react';
import { Button } from './button';
import { cn } from './cn';
import { Sheet } from './dialog';

type NavLink = ReactElement<HTMLAttributes<HTMLElement>>;

export interface NavItem {
  key: string;
  label: ReactNode;
  icon: ReactNode;
  /** An empty router link. It must set `aria-current="page"` when active, as router links do. */
  link: ReactElement;
  /** A short count or mark after the label. */
  badge?: ReactNode;
}

export interface AppShellProps {
  /** Product name or logo. */
  brand: ReactNode;
  nav: readonly NavItem[];
  /** Below 1024 px: `sheet` hides the navigation behind a menu button, `bar` shows up to five items at the bottom. */
  narrow: 'sheet' | 'bar';
  labels: { skip: string; nav: string; openMenu: string; closeMenu: string };
  /** Free space of the top bar, for example a search field or an environment badge. */
  header?: ReactNode;
  /** The account menu, at the end of the top bar. */
  account?: ReactNode;
  children: ReactNode;
}

const sideLinkClass =
  'relative flex min-h-11 items-center gap-2.5 rounded-md px-3 text-muted-foreground transition-colors before:absolute before:inset-y-2.5 before:left-0 before:w-0.5 before:rounded-full hover:bg-accent hover:text-foreground aria-[current=page]:bg-accent aria-[current=page]:font-medium aria-[current=page]:text-foreground aria-[current=page]:before:bg-primary lg:min-h-9 [&_svg]:size-4 [&_svg]:shrink-0';
const barLinkClass =
  'relative flex min-h-14 w-full flex-col items-center justify-center gap-0.5 px-1 text-center text-xs text-muted-foreground before:absolute before:inset-x-1/4 before:top-0 before:h-0.5 before:rounded-full aria-[current=page]:font-medium aria-[current=page]:text-primary aria-[current=page]:before:bg-primary [&_svg]:size-5';

function SideNav({ label, nav, onNavigate }: { label: string; nav: readonly NavItem[]; onNavigate?: () => void }) {
  return (
    <nav aria-label={label}>
      <ul className="grid gap-0.5">
        {nav.map(({ key, link, icon, label: text, badge }) => {
          const element = link as NavLink;
          return (
            <li key={key}>
              {cloneElement(element, {
                className: sideLinkClass,
                onClick: (event) => {
                  element.props.onClick?.(event);
                  onNavigate?.();
                },
                children: (
                  <>
                    {icon}
                    <span className="min-w-0 flex-1 truncate">{text}</span>
                    {badge}
                  </>
                ),
              })}
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

function BottomBar({ label, nav }: { label: string; nav: readonly NavItem[] }) {
  return (
    <nav
      aria-label={label}
      className="sticky bottom-0 z-30 border-t border-border bg-card pr-(--safe-right) pb-(--safe-bottom) pl-(--safe-left) lg:hidden"
    >
      <ul className="mx-auto flex max-w-xl">
        {nav.map(({ key, link, icon, label: text, badge }) => (
          <li key={key} className="min-w-0 flex-1">
            {cloneElement(link as NavLink, {
              className: barLinkClass,
              children: (
                <>
                  {icon}
                  <span className="max-w-full truncate">{text}</span>
                  {badge && <span className="absolute top-1 left-1/2 ml-2">{badge}</span>}
                </>
              ),
            })}
          </li>
        ))}
      </ul>
    </nav>
  );
}

/** The frame of a signed-in app: navigation, top bar and the main region. Owns every safe-area inset of the page. */
export function AppShell({ brand, nav, narrow, labels, header, account, children }: AppShellProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const main = useRef<HTMLElement>(null);
  return (
    <div className="min-h-(--app-height) lg:grid lg:grid-cols-[15rem_minmax(0,1fr)]">
      <button
        type="button"
        onClick={() => main.current?.focus()}
        className="sr-only focus:not-sr-only focus:fixed focus:top-[calc(var(--safe-top)+0.5rem)] focus:left-2 focus:z-50 focus:rounded-md focus:bg-primary focus:px-4 focus:py-2 focus:text-primary-foreground"
      >
        {labels.skip}
      </button>

      <aside className="sticky top-0 hidden h-(--app-height) flex-col border-r border-border bg-card pl-(--safe-left) lg:flex">
        <div className="flex h-13 shrink-0 items-center px-5 font-semibold">{brand}</div>
        <div className="min-h-0 flex-1 overflow-y-auto px-2 py-2">
          <SideNav label={labels.nav} nav={nav} />
        </div>
      </aside>

      <div className="flex min-h-(--app-height) min-w-0 flex-col">
        <header className="sticky top-0 z-30 border-b border-border bg-card pt-(--safe-top) pr-(--safe-right) max-lg:pl-(--safe-left)">
          <div className="flex h-13 items-center gap-2 px-4 sm:px-6">
            {narrow === 'sheet' && (
              <Button
                variant="ghost"
                size="icon"
                aria-label={labels.openMenu}
                aria-expanded={menuOpen}
                aria-haspopup="dialog"
                onClick={() => setMenuOpen(true)}
                className="-ml-2.5 lg:hidden"
              >
                <Menu aria-hidden />
              </Button>
            )}
            <div className="min-w-0 truncate font-semibold lg:hidden">{brand}</div>
            <div className="flex min-w-0 flex-1 items-center gap-2">{header}</div>
            {account}
          </div>
        </header>

        <main
          ref={main}
          tabIndex={-1}
          className={cn(
            'flex-1 pr-(--safe-right) outline-none max-lg:pl-(--safe-left)',
            narrow === 'bar' ? 'lg:pb-(--safe-bottom)' : 'pb-(--safe-bottom)',
          )}
        >
          <div className="mx-auto w-full max-w-6xl px-4 pt-5 pb-8 sm:px-6 lg:px-8 lg:pt-6">{children}</div>
        </main>

        {narrow === 'bar' && <BottomBar label={labels.nav} nav={nav} />}
      </div>

      {narrow === 'sheet' && (
        <Sheet open={menuOpen} onOpenChange={setMenuOpen} side="left" title={brand} closeLabel={labels.closeMenu}>
          <SideNav label={labels.nav} nav={nav} onNavigate={() => setMenuOpen(false)} />
        </Sheet>
      )}
    </div>
  );
}
