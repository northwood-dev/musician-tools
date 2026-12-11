import type { ElementType, HTMLAttributes, ReactNode } from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '../utils/cn';

// The card brick (#271, ADR 0001): a raised surface with the card edge, radius and shadow
// from the tokens. It replaces the hand-rolled recipes (card-base with p-4, p-4 sm:p-5,
// p-6…, and `card-base glass-effect`, whose opaque card background always won over the
// glass). It is a container, so what it holds can follow its width (@sm:, @md:…).
//   padding  none  a table or list that runs edge to edge
//            md    the usual card (inside-lg)
//            lg    a roomy one: a form, a recap (inside-xl)
const card = cva('@container rounded-lg border border-border-subtle bg-surface-raised shadow-raised', {
  variants: {
    padding: {
      none: '',
      md: 'p-inside-lg',
      lg: 'p-inside-xl',
    },
  },
  defaultVariants: { padding: 'md' },
});

type CardProps = HTMLAttributes<HTMLElement> & VariantProps<typeof card> & {
  as?: ElementType;
  children?: ReactNode;
};

export function Card({ as: Element = 'div', padding, className, children, ...rest }: CardProps) {
  return (
    <Element className={cn(card({ padding }), className)} {...rest}>
      {children}
    </Element>
  );
}
