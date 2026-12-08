// #260 — the metadata lookup behind Auto-fill builds the SongBPM address from the artist and
// the title. The network is replaced by a fake fetch that answers 404 everywhere: we only look
// at which SongBPM page was asked for. Expected addresses were checked by hand on songbpm.com.
jest.mock('node-fetch', () => jest.fn());
jest.mock('../logger', () => ({ debug: jest.fn(), info: jest.fn(), warn: jest.fn(), error: jest.fn() }));

const fetch = require('node-fetch');
const { fetchSongMetadata } = require('../services/songMetadataService');

beforeEach(() => {
  fetch.mockReset();
  fetch.mockResolvedValue({ ok: false, status: 404, text: async () => '', json: async () => ({}) });
  jest.spyOn(console, 'log').mockImplementation(() => {});
});

afterEach(() => jest.restoreAllMocks());

const songBpmPage = async (artist, title) => {
  await fetchSongMetadata({ artist, title });
  return fetch.mock.calls.map(([url]) => url).find(url => url.startsWith('https://songbpm.com/'));
};

describe('SongBPM address', () => {
  test.each([
    ['AC/DC', 'Thunderstruck', 'https://songbpm.com/@ac-dc/thunderstruck'],
    ["Guns N' Roses", "Sweet Child o' Mine", 'https://songbpm.com/@guns-n-roses/sweet-child-o-mine'],
    ['Gorillaz', 'Feel Good Inc.', 'https://songbpm.com/@gorillaz/feel-good-inc'],
    ['Earth, Wind & Fire', 'September', 'https://songbpm.com/@earth-wind-fire/september'],
    ['Pink Floyd', 'Another Brick in the Wall, Pt. 2', 'https://songbpm.com/@pink-floyd/another-brick-in-the-wall-pt-2'],
    ['The White Stripes', 'Seven Nation Army', 'https://songbpm.com/@the-white-stripes/seven-nation-army'],
  ])('%s — %s', async (artist, title, expected) => {
    expect(await songBpmPage(artist, title)).toBe(expected);
  });
});
