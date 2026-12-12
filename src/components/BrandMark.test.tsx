import { render } from '@testing-library/react';
import { BrandMark } from './BrandMark';

// #321 (#292) — the logo: a round gradient mark with a ♪, at the sizes the pages use.
test.each([
  ['sm', 'w-8', 'h-8'],
  ['md', 'w-10', 'h-10'],
  ['lg', 'w-16', 'h-16'],
  ['xl', 'w-20', 'h-20'],
] as const)('the %s mark is a round disc of its size', (size, width, height) => {
  const { container } = render(<BrandMark size={size} />);
  const mark = container.firstElementChild!;
  expect(mark).toHaveClass('rounded-full', width, height);
  expect(mark).toHaveTextContent('♪');
});

test('its ♪ is decorative: the name comes from the text or the link around it', () => {
  const { container } = render(<BrandMark size="sm" />);
  expect(container.firstElementChild).toHaveAttribute('aria-hidden', 'true');
});

test('it can be raised (the footer\'s soft shadow)', () => {
  const { container } = render(<BrandMark size="md" raised />);
  expect(container.firstElementChild).toHaveClass('shadow-overlay');
});
