import { apiFetch } from './apiFetch';

export type Profile = {
  uid: string;
  name: string;
  discriminator: string;
  handle: string;
  email: string;
  pendingEmail: string | null;
  emailVerified: boolean;
  isAdmin: boolean;
  isCurator?: boolean; // story 19.2: rehydrated into the auth user on profile load
  /** #198: the Songlist sidebar layout (ordered filter section ids); null = the default. */
  songlistFilterSections?: string[] | null;
};

export type NameUpdate = {
  name: string;
  discriminator: string;
  handle: string;
};

const API_BASE = '/api';

export const profileService = {
  async getProfile(): Promise<Profile> {
    const res = await apiFetch(`${API_BASE}/account`, { credentials: 'include' });
    if (!res.ok) throw new Error('Failed to load profile');
    return res.json();
  },

  // #198: save the Songlist sidebar layout; null = back to the default layout.
  async saveSonglistFilterSections(sections: readonly string[] | null): Promise<void> {
    const res = await apiFetch(`${API_BASE}/account/songlist-filter-sections`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sections }),
      credentials: 'include',
    });
    if (!res.ok) throw new Error('Failed to save the filter layout');
  },

  async updateName(name: string): Promise<NameUpdate> {
    const res = await apiFetch(`${API_BASE}/account/name`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name }),
      credentials: 'include',
    });
    if (res.status === 409) throw new Error('This display name is full, please choose another.');
    if (!res.ok) throw new Error("Couldn't update your name. Try again.");
    return res.json();
  },

  // Request an email change (verify-before-switch, story 7.11). The response is
  // generic — success just means "request accepted", never "address taken".
  async requestEmailChange(newEmail: string): Promise<void> {
    const res = await apiFetch(`${API_BASE}/account/email`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ newEmail }),
      credentials: 'include',
    });
    if (!res.ok) throw new Error("Couldn't request the change. Try again.");
  },

  async changePassword(currentPassword: string, newPassword: string, confirmPassword: string): Promise<void> {
    const res = await apiFetch(`${API_BASE}/account/password`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ currentPassword, newPassword, confirmPassword }),
      credentials: 'include',
    });
    if (!res.ok) {
      // Surface the server's message (e.g. "Current password is incorrect") when present.
      let message = "Couldn't change your password. Try again.";
      try {
        const body = await res.json();
        if (body && body.message) message = body.message;
      } catch { /* keep the default message */ }
      throw new Error(message);
    }
  },
};
