import { readFileSync, readdirSync } from 'fs';
import { join } from 'path';

// #155 drift guard: app pages get their frame (width, margins) and their one main title
// from <Page>. A page that writes its own `<h1>` or its own `max-w-… mx-auto` frame fails
// here, and so does a second h1 in the header. The sign-in pages and the home page keep
// their own centred layout and title, as decided in #141.
const SRC = join(__dirname, '..');
const OWN_LAYOUT = ['HomePage.tsx', 'LoginPage.tsx', 'RegisterPage.tsx', 'ForgotPasswordPage.tsx', 'ResetPasswordPage.tsx', 'VerifyEmailPage.tsx'];

const appPages = [
  ...readdirSync(join(SRC, 'pages'))
    .filter(f => f.endsWith('.tsx') && !f.includes('.test.') && !OWN_LAYOUT.includes(f))
    .map(f => `pages/${f}`),
  'components/SongsList.tsx', // the Songlist page's body
];

// A page frame: a centred max width, or (since #277) <Page>'s token margins, gutter and section.
function isOwnFrame(line: string): boolean {
  return /\bmx-auto\b/.test(line) && (/\bmax-w-(md|lg|xl|[2-7]xl)\b/.test(line) || (/\bpx-gutter\b/.test(line) && /\bpy-section\b/.test(line)));
}

test('the frame rule catches a hand-written frame, raw or in tokens (probe)', () => {
  expect(isOwnFrame('<div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">')).toBe(true);
  expect(isOwnFrame('<div className="mx-auto px-gutter py-section">')).toBe(true);
  expect(isOwnFrame('<div className="mx-auto w-fit">')).toBe(false);
});

test.each(appPages)('%s takes its frame and main title from <Page>', (rel) => {
  const source = readFileSync(join(SRC, rel), 'utf8');
  const lines = source.split('\n');
  const ownTitles = lines.flatMap((l, i) => (/<h1\b/.test(l) ? [`${rel}:${i + 1}`] : []));
  const ownFrames = lines.flatMap((l, i) => (isOwnFrame(l) ? [`${rel}:${i + 1}`] : []));
  const usesPage = /<Page\b/.test(source);
  expect({ ownTitles, ownFrames, usesPage }).toEqual({ ownTitles: [], ownFrames: [], usesPage: true });
});

test('the header logo is not a heading', () => {
  expect(readFileSync(join(SRC, 'components/Header.tsx'), 'utf8')).not.toMatch(/<h1\b/);
});
