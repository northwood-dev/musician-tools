import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import ProfilePage from '../pages/ProfilePage';
import { useAuth } from '../contexts/AuthContext';
import { profileService } from '../services/profileService';
import { ToastProvider } from '../contexts/ToastProvider';

jest.mock('../contexts/AuthContext', () => ({ useAuth: jest.fn() }));
jest.mock('../services/profileService', () => ({
  profileService: {
    getProfile: jest.fn(),
    updateName: jest.fn(),
    changePassword: jest.fn(),
    requestEmailChange: jest.fn(),
  },
}));

const mockedUseAuth = useAuth as jest.Mock;
const svc = profileService as jest.Mocked<typeof profileService>;

const PROFILE = {
  uid: 'u1', name: 'Ada', discriminator: '0042', handle: 'Ada#0042',
  email: 'ada@example.com', pendingEmail: null, emailVerified: true, isAdmin: false,
};

let patchUser: jest.Mock;
beforeEach(() => {
  jest.clearAllMocks();
  patchUser = jest.fn();
  mockedUseAuth.mockReturnValue({ patchUser });
  svc.getProfile.mockResolvedValue({ ...PROFILE });
});

test('loads the profile and shows the handle + email with a change-email control (story 7.11)', async () => {
  render(<ToastProvider><ProfilePage /></ToastProvider>);
  await screen.findByText('Ada#0042');
  expect(screen.getByText('ada@example.com')).toBeInTheDocument();
  expect(screen.getByPlaceholderText(/new email address/i)).toBeInTheDocument();
});

test('rehydrates the curator flag into the auth user on profile load (story 19.2)', async () => {
  svc.getProfile.mockResolvedValue({ ...PROFILE, isCurator: true });
  render(<ToastProvider><ProfilePage /></ToastProvider>);
  await screen.findByText('Ada#0042');
  expect(patchUser).toHaveBeenCalledWith({ isCurator: true });
});

test('requesting an email change shows the generic message (never reveals availability)', async () => {
  svc.requestEmailChange.mockResolvedValue(undefined);
  render(<ToastProvider><ProfilePage /></ToastProvider>);
  await screen.findByText('Ada#0042');

  fireEvent.change(screen.getByPlaceholderText(/new email address/i), { target: { value: 'new@example.com' } });
  fireEvent.click(screen.getByRole('button', { name: /change email/i }));

  await waitFor(() => expect(svc.requestEmailChange).toHaveBeenCalledWith('new@example.com'));
  await screen.findByText(/if that address is available/i);
  expect(screen.queryByText(/taken|in use|already exists/i)).toBeNull();
});

test('saving a new name updates the handle and patches the auth user', async () => {
  svc.updateName.mockResolvedValue({ name: 'Bea', discriminator: '0042', handle: 'Bea#0042' });
  render(<ToastProvider><ProfilePage /></ToastProvider>);
  await screen.findByText('Ada#0042');

  fireEvent.change(screen.getByPlaceholderText('Display name'), { target: { value: 'Bea' } });
  fireEvent.click(screen.getByRole('button', { name: /save name/i }));

  await waitFor(() => expect(svc.updateName).toHaveBeenCalledWith('Bea'));
  expect(patchUser).toHaveBeenCalledWith({ name: 'Bea', discriminator: '0042', handle: 'Bea#0042' });
  await screen.findByText('Bea#0042');
});

test('password change is blocked client-side when shorter than 10 chars', async () => {
  render(<ToastProvider><ProfilePage /></ToastProvider>);
  await screen.findByText('Ada#0042');

  fireEvent.change(screen.getByPlaceholderText('Current password'), { target: { value: 'oldpass123' } });
  fireEvent.change(screen.getByPlaceholderText('New password (at least 10 characters)'), { target: { value: 'short' } });
  fireEvent.change(screen.getByPlaceholderText('Confirm new password'), { target: { value: 'short' } });
  fireEvent.click(screen.getByRole('button', { name: /change password/i }));

  await screen.findByText(/at least 10 characters/i);
  expect(svc.changePassword).not.toHaveBeenCalled();
});

test('a valid password change calls the service and clears the fields', async () => {
  svc.changePassword.mockResolvedValue(undefined);
  render(<ToastProvider><ProfilePage /></ToastProvider>);
  await screen.findByText('Ada#0042');

  fireEvent.change(screen.getByPlaceholderText('Current password'), { target: { value: 'oldpass123' } });
  fireEvent.change(screen.getByPlaceholderText('New password (at least 10 characters)'), { target: { value: 'brandnewpass' } });
  fireEvent.change(screen.getByPlaceholderText('Confirm new password'), { target: { value: 'brandnewpass' } });
  fireEvent.click(screen.getByRole('button', { name: /change password/i }));

  await waitFor(() => expect(svc.changePassword).toHaveBeenCalledWith('oldpass123', 'brandnewpass', 'brandnewpass'));
  // #379: the success is the system's toast (#352).
  await waitFor(() => expect(screen.getByRole('status', { name: 'Notification' }))
    .toHaveTextContent('Password changed. Your other sessions were signed out.'));
});

// #379: a saved name is the system's toast; a network failure isn't shown raw.
// #379 review: the server's own words are passed through, ending with a period (#352).
test("the server's message gets its final period", async () => {
  svc.changePassword.mockRejectedValue(new Error('Current password is incorrect'));
  render(<ToastProvider><ProfilePage /></ToastProvider>);
  await screen.findByText('Ada#0042');
  fireEvent.change(screen.getByPlaceholderText('Current password'), { target: { value: 'wrongpass12' } });
  fireEvent.change(screen.getByPlaceholderText('New password (at least 10 characters)'), { target: { value: 'brandnewpass' } });
  fireEvent.change(screen.getByPlaceholderText('Confirm new password'), { target: { value: 'brandnewpass' } });
  fireEvent.click(screen.getByRole('button', { name: /change password/i }));
  expect(await screen.findByText('Current password is incorrect.')).toBeInTheDocument();
});

test('a saved name says so in the toast', async () => {
  svc.updateName.mockResolvedValue({ name: 'Bob', discriminator: '0042', handle: 'Bob#0042' } as never);
  render(<ToastProvider><ProfilePage /></ToastProvider>);
  await screen.findByText('Ada#0042');
  const nameInput = screen.getByDisplayValue('Ada');
  fireEvent.change(nameInput, { target: { value: 'Bob' } });
  fireEvent.submit(nameInput.closest('form')!);
  await waitFor(() => expect(screen.getByRole('status', { name: 'Notification' })).toHaveTextContent('Display name updated.'));
});

test('a network failure on a name save says the form\'s sentence, not "Failed to fetch"', async () => {
  svc.updateName.mockRejectedValue(new TypeError('Failed to fetch'));
  render(<ToastProvider><ProfilePage /></ToastProvider>);
  await screen.findByText('Ada#0042');
  const nameInput = screen.getByDisplayValue('Ada');
  fireEvent.change(nameInput, { target: { value: 'Bob' } });
  fireEvent.submit(nameInput.closest('form')!);
  expect(await screen.findByText("Couldn't update your name. Try again.")).toBeInTheDocument();
  expect(screen.queryByText('Failed to fetch')).toBeNull();
});

// The page always holds the (empty) loading-error region (#224): an action's error is the other alert.
const actionAlert = () => screen.findByRole('alert', { name: (name: string) => name !== 'Loading error' });

describe('Profile errors are announced at once (#127)', () => {
  test('a failed load', async () => {
    svc.getProfile.mockRejectedValue(new Error('boom'));
    render(<ToastProvider><ProfilePage /></ToastProvider>);
    await screen.findByText("Couldn't load your profile.");
    expect(screen.getByRole('alert', { name: 'Loading error' })).toHaveTextContent("Couldn't load your profile.");
  });

  test('a refused password change', async () => {
    render(<ToastProvider><ProfilePage /></ToastProvider>);
    await screen.findByText('Ada#0042');
    fireEvent.change(screen.getByPlaceholderText('Current password'), { target: { value: 'oldpass123' } });
    fireEvent.change(screen.getByPlaceholderText('New password (at least 10 characters)'), { target: { value: 'short' } });
    fireEvent.change(screen.getByPlaceholderText('Confirm new password'), { target: { value: 'short' } });
    fireEvent.click(screen.getByRole('button', { name: /change password/i }));
    expect(await actionAlert()).toHaveTextContent(/at least 10 characters/i);
  });

  test('a refused name', async () => {
    svc.updateName.mockRejectedValue(new Error('Name already taken'));
    render(<ToastProvider><ProfilePage /></ToastProvider>);
    await screen.findByText('Ada#0042');
    const nameInput = screen.getByDisplayValue('Ada');
    fireEvent.change(nameInput, { target: { value: 'Bob' } });
    fireEvent.submit(nameInput.closest('form')!);
    expect(await actionAlert()).toHaveTextContent('Name already taken');
  });

  test('a refused email change', async () => {
    svc.requestEmailChange.mockRejectedValue(new Error('Invalid email'));
    render(<ToastProvider><ProfilePage /></ToastProvider>);
    await screen.findByText('Ada#0042');
    fireEvent.change(screen.getByPlaceholderText('New email address'), { target: { value: 'new@example.com' } });
    fireEvent.click(screen.getByRole('button', { name: /change email/i }));
    expect(await actionAlert()).toHaveTextContent('Invalid email');
  });

  test('the same password mistake twice is announced twice (a new alert each time)', async () => {
    render(<ToastProvider><ProfilePage /></ToastProvider>);
    await screen.findByText('Ada#0042');
    fireEvent.change(screen.getByPlaceholderText('Current password'), { target: { value: 'oldpass123' } });
    fireEvent.change(screen.getByPlaceholderText('New password (at least 10 characters)'), { target: { value: 'short' } });
    fireEvent.change(screen.getByPlaceholderText('Confirm new password'), { target: { value: 'short' } });
    fireEvent.click(screen.getByRole('button', { name: /change password/i }));
    const first = await actionAlert();
    fireEvent.click(screen.getByRole('button', { name: /change password/i }));
    const second = await actionAlert();
    expect(second).toHaveTextContent(/at least 10 characters/i);
    expect(second).not.toBe(first);
  });
});

// #224: a profile that didn't load says so with Retry, in place of the name form (saving a name
// typed into an empty field would be a blind write), and without the email section. Password
// doesn't need the profile.
describe('a failed profile load (#224)', () => {
  test('offers Retry instead of the name and email forms; the password form stays', async () => {
    svc.getProfile.mockRejectedValueOnce(new Error('boom'));
    render(<ToastProvider><ProfilePage /></ToastProvider>);
    expect(await screen.findByText("Couldn't load your profile.")).toBeInTheDocument();
    expect(screen.queryByPlaceholderText('Display name')).toBeNull();
    // Email too: without the profile, the page can't tell a current address to verify first.
    expect(screen.queryByPlaceholderText('New email address')).toBeNull();
    expect(screen.getByPlaceholderText('Confirm new password')).toBeInTheDocument();
  });

  test('Retry loads the profile and brings the name form back', async () => {
    svc.getProfile.mockRejectedValueOnce(new Error('boom'));
    render(<ToastProvider><ProfilePage /></ToastProvider>);
    fireEvent.click(await screen.findByRole('button', { name: 'Retry' }));
    expect(await screen.findByText('Ada#0042')).toBeInTheDocument();
    expect(screen.getByPlaceholderText('Display name')).toHaveValue('Ada');
    expect(screen.queryByText("Couldn't load your profile.")).toBeNull();
  });
});
