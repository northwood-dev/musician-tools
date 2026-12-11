import { render, screen } from '@testing-library/react';
import { Section, SectionTitle } from './Section';

// #271 — a page section and its title: one recipe per heading level instead of eleven, and
// one spacing between a section's elements. A titled section is a region named by its title.

describe('SectionTitle', () => {
  test('is a level-2 heading by default, level 3 when asked', () => {
    const { rerender } = render(<SectionTitle>Password</SectionTitle>);
    expect(screen.getByRole('heading', { level: 2, name: 'Password' })).toBeInTheDocument();
    rerender(<SectionTitle level={3}>Instruments</SectionTitle>);
    expect(screen.getByRole('heading', { level: 3, name: 'Instruments' })).toBeInTheDocument();
  });

  test('one recipe per level, on the tokens', () => {
    const { rerender } = render(<SectionTitle>A</SectionTitle>);
    expect(screen.getByRole('heading')).toHaveClass('text-lg', 'font-semibold', 'text-text');
    rerender(<SectionTitle level={3}>A</SectionTitle>);
    expect(screen.getByRole('heading')).toHaveClass('text-base', 'font-semibold', 'text-text');
  });

  test('a small title, for a block inside a form or a sidebar, at either level', () => {
    const { rerender } = render(<SectionTitle size="sm">From the Catalog</SectionTitle>);
    expect(screen.getByRole('heading', { level: 2 })).toHaveClass('text-sm', 'font-semibold', 'text-text');
    expect(screen.getByRole('heading')).not.toHaveClass('text-lg');
    rerender(<SectionTitle level={3} size="sm">Filters</SectionTitle>);
    expect(screen.getByRole('heading', { level: 3 })).toHaveClass('text-sm');
    expect(screen.getByRole('heading')).not.toHaveClass('text-base');
  });

  test('keeps an id for a link to it', () => {
    render(<SectionTitle id="email-title">Email</SectionTitle>);
    expect(screen.getByRole('heading')).toHaveAttribute('id', 'email-title');
  });
});

describe('Section', () => {
  test('a titled section is a region named by its title', () => {
    render(<Section title="Display name"><p>form</p></Section>);
    const region = screen.getByRole('region', { name: 'Display name' });
    expect(region.tagName).toBe('SECTION');
    expect(screen.getByRole('heading', { level: 2, name: 'Display name' })).toBeInTheDocument();
    expect(region).toHaveTextContent('form');
  });

  test('the title level follows the section level', () => {
    render(<Section title="Tuning" level={3}>x</Section>);
    expect(screen.getByRole('heading', { level: 3, name: 'Tuning' })).toBeInTheDocument();
  });

  test('an optional description sits under the title', () => {
    render(<Section title="Email" description="Used to sign in.">x</Section>);
    expect(screen.getByText('Used to sign in.')).toHaveClass('text-text-muted');
  });

  test('without a title: no heading, a plain section', () => {
    render(<Section aria-label="Results">x</Section>);
    expect(screen.queryByRole('heading')).toBeNull();
    expect(screen.getByRole('region', { name: 'Results' })).toBeInTheDocument();
  });

  test('its elements are a between-md gap apart', () => {
    render(<Section title="A" data-testid="s">x</Section>);
    expect(screen.getByTestId('s')).toHaveClass('flex', 'flex-col', 'gap-between-md');
  });
});
