import { StrictMode, useEffect, useState } from 'react';
import { createBrowserRouter, Link, Outlet, RouterProvider, useNavigate } from 'react-router-dom';
import { render, screen, act } from '@testing-library/react';
import { ToastProvider } from '../contexts/ToastProvider';
import { useToast, useToastPageChange } from '../contexts/ToastContext';
import { DATA_ROUTER_FUTURE, PROVIDER_FUTURE } from '../routerFuture';

// The app's one toast system (#352), mounted above the router so a message survives the page
// that raised it (story 24.2).

function Raiser({ text, tone = 'success' }: { text: string; tone?: 'success' | 'error' }) {
  const toast = useToast();
  return <button onClick={() => toast[tone](text)}>raise {tone}</button>;
}

// A page that can remove itself, standing in for a route change / unmount mid-batch.
function DisappearingPage({ text }: { text: string }) {
  const [mounted, setMounted] = useState(true);
  const toast = useToast();
  if (!mounted) return <div>page partie</div>;
  return (
    <button onClick={() => { toast.error(text); setMounted(false); }}>
      lancer puis quitter
    </button>
  );
}

const renderWithProvider = (ui: React.ReactNode) => render(
  <StrictMode>
    <ToastProvider>{ui}</ToastProvider>
  </StrictMode>
);

const status = () => screen.getByRole('status', { name: 'Notification' });
const alert = () => screen.getByRole('alert');
const noAlert = () => expect(screen.queryByRole('alert')).toBeNull();
const click = (name: string) => act(() => { screen.getByRole('button', { name }).click(); });

afterEach(() => { jest.useRealTimers(); });

test('une réussite est annoncée poliment et s\'efface après 2,5 s', () => {
  jest.useFakeTimers();
  renderWithProvider(<Raiser text="Song deleted." />);
  click('raise success');
  expect(status()).toHaveTextContent('Song deleted.');
  noAlert();

  act(() => { jest.advanceTimersByTime(2500 + 10); });
  expect(screen.queryByText('Song deleted.')).toBeNull();
});

test('une erreur est une alerte et reste jusqu\'à son ✕', () => {
  jest.useFakeTimers();
  renderWithProvider(<Raiser text="Couldn't delete the song." tone="error" />);
  click('raise error');
  expect(alert()).toHaveTextContent("Couldn't delete the song.");
  expect(status()).toBeEmptyDOMElement();

  // Never on a timer: an error must not go unseen.
  act(() => { jest.advanceTimersByTime(60_000); });
  expect(alert()).toHaveTextContent("Couldn't delete the song.");

  click('Dismiss');
  noAlert();
});

test('le plus récent remplace le précédent, quel que soit son genre — jamais deux toasts', () => {
  jest.useFakeTimers();
  renderWithProvider(<><Raiser text="Couldn't save." tone="error" /><Raiser text="Saved." /></>);
  click('raise error');
  click('raise success');
  expect(status()).toHaveTextContent('Saved.');
  noAlert();

  click('raise error');
  expect(alert()).toHaveTextContent("Couldn't save.");
  expect(status()).toBeEmptyDOMElement();
  // The timer of the replaced success must not clear the error.
  act(() => { jest.advanceTimersByTime(2500 + 10); });
  expect(alert()).toHaveTextContent("Couldn't save.");
});

test('LE CŒUR — le message survit au démontage de la page qui l\'a levé', () => {
  renderWithProvider(<DisappearingPage text="You left while songs were being added." />);
  click('lancer puis quitter');
  expect(screen.getByText('page partie')).toBeInTheDocument();
  expect(screen.getByText('You left while songs were being added.')).toBeInTheDocument();
});

test('un composant hors provider ne casse pas — il se tait', () => {
  render(<Raiser text="ignoré" />);
  expect(() => screen.getByRole('button', { name: 'raise success' }).click()).not.toThrow();
});

test('dismiss(message) takes that toast away, but never a newer one', () => {
  function Row() {
    const toast = useToast();
    return (
      <>
        <button onClick={() => toast.error("The name can't be empty.")}>fail</button>
        <button onClick={() => toast.success('Saved.')}>other</button>
        <button onClick={() => toast.dismiss("The name can't be empty.")}>cancel</button>
      </>
    );
  }
  renderWithProvider(<Row />);
  click('fail');
  click('cancel');
  noAlert();

  click('fail');
  click('other');
  click('cancel');
  expect(status()).toHaveTextContent('Saved.');
});

// #387: an error toast belongs to the page it was raised on. A real browser router, because the
// provider reads the path the browser is on.
describe('a page change', () => {
  function Layout() {
    useToastPageChange();
    return <Outlet />;
  }
  function PageA() {
    const toast = useToast();
    const navigate = useNavigate();
    return (
      <>
        <button onClick={() => toast.error('Couldn\'t do it.')}>fail here</button>
        <button onClick={() => { toast.error('Couldn\'t save on the way out.'); navigate('/b'); }}>fail and leave</button>
        <button onClick={() => navigate('/a?page=2')}>next page of the list</button>
        <button onClick={() => navigate('/a2', { replace: true })}>rewrite the address</button>
        <button onClick={() => toast.success('Saved.')}>succeed</button>
        <Link to="/b">go to B</Link>
      </>
    );
  }
  // Abandoned work: says so as it unmounts, after the path changed.
  function PageAbandoning() {
    const toast = useToast();
    useEffect(() => () => toast.error('Cut short when you left the page.'), [toast]);
    return <Link to="/b">go to B</Link>;
  }
  const renderRoutes = (start: string) => {
    window.history.replaceState(null, '', start);
    const router = createBrowserRouter([{
      element: <Layout />,
      children: [
        { path: '/a', element: <PageA /> },
        { path: '/abandon', element: <PageAbandoning /> },
        { path: '/a2', element: <PageA /> },
        { path: '/b', element: <p>page B</p> },
      ],
    }], { future: DATA_ROUTER_FUTURE });
    render(<StrictMode><ToastProvider><RouterProvider router={router} future={PROVIDER_FUTURE} /></ToastProvider></StrictMode>);
  };
  const settle = () => act(() => new Promise(r => setTimeout(r, 10)));

  test('an error raised on the page goes when the user moves to another page', async () => {
    renderRoutes('/a');
    click('fail here');
    await settle();
    expect(alert()).toHaveTextContent("Couldn't do it.");
    await act(async () => { screen.getByRole('link', { name: 'go to B' }).click(); });
    await screen.findByText('page B');
    noAlert();
  });

  test('an error raised on the way out stays, to be read on the next page', async () => {
    renderRoutes('/a');
    click('fail and leave');
    await screen.findByText('page B');
    await settle();
    expect(alert()).toHaveTextContent("Couldn't save on the way out.");
  });

  test('an error raised as the page unmounts stays on the next page', async () => {
    renderRoutes('/abandon');
    await act(async () => { screen.getByRole('link', { name: 'go to B' }).click(); });
    await screen.findByText('page B');
    await settle();
    expect(alert()).toHaveTextContent('Cut short when you left the page.');
  });

  test('a change of query only (the pagination, a filter) keeps it', async () => {
    renderRoutes('/a');
    click('fail here');
    await settle();
    click('next page of the list');
    await settle();
    expect(window.location.search).toBe('?page=2');
    expect(alert()).toHaveTextContent("Couldn't do it.");
  });

  // #387 review: a form's address gets its new uid (/songs/new → /songs/:uid) — same page.
  test('an address rewritten in place (replace) keeps it, and a later move still takes it', async () => {
    renderRoutes('/a');
    click('fail here');
    await settle();
    click('rewrite the address');
    await settle();
    expect(window.location.pathname).toBe('/a2');
    expect(alert()).toHaveTextContent("Couldn't do it.");
    await act(async () => { screen.getByRole('link', { name: 'go to B' }).click(); });
    await screen.findByText('page B');
    noAlert();
  });

  test('a success raised before leaving still shows on the next page', async () => {
    renderRoutes('/a');
    click('succeed');
    await act(async () => { screen.getByRole('link', { name: 'go to B' }).click(); });
    await screen.findByText('page B');
    expect(status()).toHaveTextContent('Saved.');
  });
});
