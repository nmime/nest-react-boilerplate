import { productName } from '@app/contracts';
import { PageHeader, type PageHeaderProps } from '@app/ui';
import { type ReactNode, useEffect } from 'react';

export function usePageTitle(title: string) {
  useEffect(() => {
    document.title = `${title} · ${productName}`;
  }, [title]);
}

interface PageProps extends PageHeaderProps {
  title: string;
  children: ReactNode;
}

/** Every page inside the shell: names the browser tab and holds the only `h1`. */
export function Page({ children, ...header }: PageProps) {
  usePageTitle(header.title);
  return (
    <>
      <PageHeader {...header} />
      {children}
    </>
  );
}
