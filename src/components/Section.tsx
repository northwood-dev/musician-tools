import { useId, type HTMLAttributes, type ReactNode } from 'react';
import { cva } from 'class-variance-authority';
import { cn } from '../utils/cn';
import { CAPS_TEXT } from './capsText';

// A page section and its title (#271, ADR 0001). Eleven section-title recipes (text-lg or
// text-xl, medium or semibold, each with its own margins) become one per heading level, and
// a section's elements are one `between-md` gap apart. The container that stacks sections
// spaces them with `gap-section`, a spacing that follows the screen.

// size  md  the section title (text-lg at level 2, text-base at level 3)
//       sm  a small title for a block inside a form, a sidebar or a page aside (text-sm)
//       caps  a quiet small-caps title over a group of controls (the Songlist sidebar's
//             "Hidden filters", #342), like a `caps` field label
const title = cva('font-semibold', {
  variants: {
    level: { 2: '', 3: '' },
    size: { md: 'text-text', sm: 'text-sm text-text', caps: CAPS_TEXT },
  },
  compoundVariants: [
    { size: 'md', level: 2, class: 'text-lg' },
    { size: 'md', level: 3, class: 'text-base' },
  ],
  defaultVariants: { level: 2, size: 'md' },
});

type Level = 2 | 3;
type Size = 'md' | 'sm' | 'caps';

export function SectionTitle({ level = 2, size = 'md', className, children, ...rest }: HTMLAttributes<HTMLHeadingElement> & { level?: Level; size?: Size }) {
  const Heading = level === 3 ? 'h3' : 'h2';
  return <Heading className={cn(title({ level, size }), className)} {...rest}>{children}</Heading>;
}

type SectionProps = Omit<HTMLAttributes<HTMLElement>, 'title'> & {
  title?: ReactNode;
  description?: ReactNode;
  level?: Level;
  children?: ReactNode;
};

export function Section({ title: heading, description, level = 2, className, children, ...rest }: SectionProps) {
  const titleId = useId();
  return (
    <section
      aria-labelledby={heading ? titleId : undefined}
      className={cn('flex flex-col gap-between-md', className)}
      {...rest}
    >
      {heading && (
        <div>
          <SectionTitle id={titleId} level={level}>{heading}</SectionTitle>
          {description && <p className="mt-between-xs text-sm text-text-muted">{description}</p>}
        </div>
      )}
      {children}
    </section>
  );
}
