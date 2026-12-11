import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { cn } from '../utils/cn';

// The page block of the design pass (#141, #155): the frame of every app page — its
// width, its margins and its one main title (the page's level-1 heading). Six widths and
// three margin recipes had grown per page family; two named widths remain for app pages
// (the sign-in pages and the home page keep their own centred layout, #141):
//   content  forms, details, Profile, collection compose, aliases
//   wide     Songlist, the My* pages, Catalog lists
// `title` is the page's h1 (the header's logo is not a heading), `description` a line
// under it, `actions` the buttons on the right of the title (e.g. "New entry").
// `back` is the way back, a small link above the title ("← Songlist", #285): a route
// (`to`), or a handler when leaving does something first (the song form saves its last
// edit). Its name says where it goes: "Back to Songlist".
export type PageWidth = 'content' | 'wide';

const WIDTH: Record<PageWidth, string> = {
  content: 'max-w-3xl',
  wide: 'max-w-7xl',
};

const PAGE_TITLE = 'text-2xl font-semibold text-text';

export type PageBack = { label: string } & ({ to: string; onClick?: never } | { onClick: () => void; to?: never });

const BACK = 'mb-between-sm inline-flex items-center gap-between-xs text-sm text-text-muted hover:text-accent-text';

function BackLink({ back }: { back: PageBack }) {
  const content = <><span aria-hidden="true">←</span> {back.label}</>;
  const name = `Back to ${back.label}`;
  return back.to !== undefined
    ? <Link to={back.to} className={BACK} aria-label={name}>{content}</Link>
    : <button type="button" className={BACK} aria-label={name} onClick={back.onClick}>{content}</button>;
}

// The main title on its own, for a page whose title is editable in place (a collection
// being renamed): the page passes no `title` to <Page> and renders this where it needs it,
// `sr-only` while the input stands in for it, so the page always keeps its one h1.
export function PageTitle({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <h1 className={cn(PAGE_TITLE, className)}>{children}</h1>;
}

export function Page({
  width,
  title,
  description,
  actions,
  back,
  children,
  className = '',
}: {
  width: PageWidth;
  back?: PageBack;
  title?: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  children?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn('w-full', WIDTH[width], 'mx-auto px-gutter py-section', className)}>
      {back && <BackLink back={back} />}
      {title && (
        <div className="mb-between-xl flex flex-wrap items-start justify-between gap-between-md">
          <div className="min-w-0">
            <PageTitle>{title}</PageTitle>
            {description && <p className="mt-between-xs text-sm text-text-muted">{description}</p>}
          </div>
          {actions && <div className="flex shrink-0 flex-wrap items-center gap-between-sm">{actions}</div>}
        </div>
      )}
      {children}
    </div>
  );
}
