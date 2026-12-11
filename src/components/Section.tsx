import { useId, type HTMLAttributes, type ReactNode } from 'react';
import { cva } from 'class-variance-authority';
import { cn } from '../utils/cn';

// A page section and its title (#271, ADR 0001). Eleven section-title recipes (text-lg or
// text-xl, medium or semibold, each with its own margins) become one per heading level, and
// a section's elements are one `between-md` gap apart. The container that stacks sections
// spaces them with `gap-section`, a spacing that follows the screen.

const title = cva('font-semibold text-text', {
  variants: {
    level: {
      2: 'text-lg',
      3: 'text-base',
    },
  },
  defaultVariants: { level: 2 },
});

type Level = 2 | 3;

export function SectionTitle({ level = 2, className, children, ...rest }: HTMLAttributes<HTMLHeadingElement> & { level?: Level }) {
  const Heading = level === 3 ? 'h3' : 'h2';
  return <Heading className={cn(title({ level }), className)} {...rest}>{children}</Heading>;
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
