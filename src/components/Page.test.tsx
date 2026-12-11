import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { ROUTER_FUTURE } from '../routerFuture';
import { Page } from './Page';

test('the title is the page\'s one level-1 heading', () => {
  render(<Page width="wide" title="My sessions"><p>content</p></Page>);
  expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
  expect(screen.getByRole('heading', { level: 1, name: 'My sessions' })).toBeInTheDocument();
  expect(screen.getByText('content')).toBeInTheDocument();
});

test('an optional description and actions sit with the title', () => {
  render(
    <Page width="content" title="Catalog" description="Ready-made songs to add to your songlist." actions={<button type="button">New entry</button>}>
      <p>list</p>
    </Page>,
  );
  expect(screen.getByText('Ready-made songs to add to your songlist.')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'New entry' })).toBeInTheDocument();
});

test.each(['content', 'wide'] as const)('the %s width renders', (width) => {
  render(<Page width={width} title="Profile"><p>x</p></Page>);
  expect(screen.getByRole('heading', { level: 1, name: 'Profile' })).toBeInTheDocument();
});

// In the app the frame sits in a flex column (<main>), where `mx-auto` alone shrinks it to
// its content: a page of short fields (Profile) fell to a third of its width. It takes the
// full width, up to its maximum.
test('the frame takes the full width, up to its maximum', () => {
  const { container } = render(<Page width="content" title="Profile"><input aria-label="x" /></Page>);
  expect(container.firstElementChild).toHaveClass('w-full', 'max-w-3xl', 'mx-auto');
});

// #285: the way back is a small link above the title ("← Songlist"), not a button in a card.
// Its name says where it goes ("Back to Songlist"), and keeps the visible word.
test('a back link to a route sits above the title', () => {
  render(<MemoryRouter future={ROUTER_FUTURE}><Page width="content" title="Catalog entry" back={{ label: 'Catalog', to: '/catalog' }}><p>x</p></Page></MemoryRouter>);
  const back = screen.getByRole('link', { name: 'Back to Catalog' });
  expect(back).toHaveAttribute('href', '/catalog');
  expect(back).toHaveTextContent('Catalog');
  expect(back.compareDocumentPosition(screen.getByRole('heading', { level: 1 }))).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
});

test('a back action runs its handler (the song form saves before leaving)', () => {
  const onClick = jest.fn();
  render(<Page width="content" title="Edit song" back={{ label: 'Songlist', onClick }}><p>x</p></Page>);
  fireEvent.click(screen.getByRole('button', { name: 'Back to Songlist' }));
  expect(onClick).toHaveBeenCalledTimes(1);
});
