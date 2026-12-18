import { StrictMode, useState } from 'react';
import { render, screen, act } from '@testing-library/react';
import { ToastProvider } from '../contexts/ToastProvider';
import { useToast } from '../contexts/ToastContext';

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
