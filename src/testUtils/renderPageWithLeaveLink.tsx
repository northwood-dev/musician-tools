import type { ReactElement } from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { Link, MemoryRouter, Route, Routes } from 'react-router-dom';
import { ROUTER_FUTURE } from '../routerFuture';
import ToastProvider from '../contexts/ToastProvider';

// Renders a page under the toast system and a router, next to a link that leaves it, so a
// test can exercise what happens when the page unmounts.
export function renderPageWithLeaveLink(page: ReactElement) {
  return render(
    <ToastProvider>
      <MemoryRouter initialEntries={['/page']} future={ROUTER_FUTURE}>
        <Link to="/elsewhere">Leave</Link>
        <Routes>
          <Route path="/page" element={page} />
          <Route path="/elsewhere" element={<p>Another page</p>} />
        </Routes>
      </MemoryRouter>
    </ToastProvider>
  );
}

export async function leavePage() {
  fireEvent.click(screen.getByRole('link', { name: 'Leave' }));
  await screen.findByText('Another page');
}
