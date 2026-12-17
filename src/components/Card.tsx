import type { ComponentPropsWithoutRef, ElementType, ReactNode } from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '../utils/cn';

// The card brick (#271, ADR 0001): a raised surface with the card edge, radius and shadow
// from the tokens. It replaces the hand-rolled recipes (card-base with a padding picked by
// hand, 16 to 24 px, and `card-base glass-effect`, whose opaque card background always won
// over the glass). It is a container, so what it holds can follow its width (@sm:, @md:…).
//   padding  none  a table or list that runs edge to edge
//            sm    a toolbar, one line of controls (the selection bar, #351): inside-sm by
//                  inside-md
//            md    the usual card (inside-lg)
//            lg    a roomy one: a form, a recap (inside-xl)
//   tone     raised  the usual card, resting on the page
//            nested  a card inside a card (the Songlist sidebar's filter modules, #283): one step
//                    above its parent — a lighter shade in dark, a clear edge and a small shadow
//                    in light (elevation reads by lightness in dark, by shadow in light)
const card = cva('@container rounded-lg border', {
  variants: {
    tone: {
      raised: 'border-border-subtle bg-surface-raised shadow-raised',
      nested: 'border-border-rest bg-surface-nested shadow-rest',
    },
    padding: {
      none: '',
      sm: 'py-inside-sm px-inside-md',
      md: 'p-inside-lg',
      lg: 'p-inside-xl',
    },
  },
  defaultVariants: { tone: 'raised', padding: 'md' },
});

// Polymorphic: `as="button"` takes a button's attributes (type…), `as="aside"` an aside's.
type CardProps<E extends ElementType> = VariantProps<typeof card> & {
  as?: E;
  className?: string;
  children?: ReactNode;
} & Omit<ComponentPropsWithoutRef<E>, 'as' | 'className' | 'children'>;

export function Card<E extends ElementType = 'div'>({ as, tone, padding, className, children, ...rest }: CardProps<E>) {
  const Element: ElementType = as ?? 'div';
  return (
    <Element className={cn(card({ tone, padding }), className)} {...rest}>
      {children}
    </Element>
  );
}
