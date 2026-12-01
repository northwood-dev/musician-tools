import { apiFetch } from './apiFetch';
const API_BASE = '/api/songs';

export interface SongPlay {
  uid: string;
  songUid: string;
  instrumentUid: string | null;
  instrumentType: string | null;
  playedAt: string;
  createdAt: string;
  updatedAt: string;
}

// #250: the answer to Mark as played — the play, plus whether the song had no duration and its
// session entry was left without minutes (never set when no session entry was involved).
export type MarkedPlay = SongPlay & { noDuration?: boolean };

export interface MarkPlayedDTO {
  instrumentType?: string;
  // Client-local day of the play (FR19/FR21): the server no longer dates the
  // play from its own clock. Always YYYY-MM-DD built from local components.
  playedOn: string;
}

export const songPlayService = {
  async markPlayed(songUid: string, dto: MarkPlayedDTO): Promise<MarkedPlay> {
    const response = await apiFetch(`${API_BASE}/${songUid}/plays`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(dto),
      credentials: 'include'
    });
    if (!response.ok) {
      throw new Error('Failed to mark song as played');
    }
    return response.json();
  },

  async getPlays(songUid: string): Promise<SongPlay[]> {
    const response = await apiFetch(`${API_BASE}/${songUid}/plays`, {
      credentials: 'include'
    });
    if (!response.ok) {
      throw new Error('Failed to fetch song plays');
    }
    return response.json();
  },

  // #244: the Songlist's plays in one request — each song's latest play per instrument, by song
  // (a song never played is absent). A song's page keeps getPlays for its whole history.
  async getLastPlays(): Promise<Record<string, SongPlay[]>> {
    const response = await apiFetch(`${API_BASE}/last-plays`, {
      credentials: 'include'
    });
    if (!response.ok) {
      throw new Error('Failed to fetch last plays');
    }
    return response.json();
  },

  getLastPlayForInstrument(plays: SongPlay[], instrumentUid?: string): SongPlay | undefined {
    const filtered = plays.filter(p => p.instrumentUid === (instrumentUid || null));
    return filtered.length > 0 ? filtered[0] : undefined;
  },
};
