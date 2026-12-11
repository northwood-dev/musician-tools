import type { ComponentPropsWithoutRef, ElementType, ReactNode } from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '../utils/cn';

// The card brick (#271, ADR 0001): a raised surface with the card edge, radius and shadow
// from the tokens. It replaces the hand-rolled recipes (card-base with a padding picked by
// hand, 16 to 24 px, and `card-base glass-effect`, whose opaque card background always won
// over the glass). It is a container, so what it holds can follow its width (@sm:, @md:…).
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

// Polymorphic: `as="button"` takes a button's attributes (type…), `as="aside"` an aside's.
type CardProps<E extends ElementType> = VariantProps<typeof card> & {
  as?: E;
  className?: string;
  children?: ReactNode;
} & Omit<ComponentPropsWithoutRef<E>, 'as' | 'className' | 'children'>;

export function Card<E extends ElementType = 'div'>({ as, padding, className, children, ...rest }: CardProps<E>) {
  const Element: ElementType = as ?? 'div';
  return (
    <Element className={cn(card({ padding }), className)} {...rest}>
      {children}
    </Element>
  );
}
