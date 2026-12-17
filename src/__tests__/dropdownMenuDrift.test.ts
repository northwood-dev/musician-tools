import { linesWith } from '../test/driftGuard';

// #351 drift guard: the app's menu of actions is the selection bar's Actions menu, on Radix
// DropdownMenu (ADR 0001, decision 6: keyboard, Escape, focus return, outside press). Radix
// DropdownMenu is imported only inside the brick, so a second menu goes through it instead of
// growing its own. A comment that names it is not code.
const isComment = (line: string) => /^\s*(\/\/|\*|\{\/\*)/.test(line);
export const importsDropdownMenu = (line: string) => !isComment(line) && /from ['"]@radix-ui\/react-dropdown-menu['"]/.test(line);

const OWNER = 'components/BulkActionBar.tsx';

test('the guard catches what it should (probe)', () => {
  expect(importsDropdownMenu("import * as DropdownMenu from '@radix-ui/react-dropdown-menu';")).toBe(true);
  expect(importsDropdownMenu('import { Root, Item } from "@radix-ui/react-dropdown-menu";')).toBe(true);
  expect(importsDropdownMenu("import * as Popover from '@radix-ui/react-popover';")).toBe(false);
  expect(importsDropdownMenu("// Radix DropdownMenu from '@radix-ui/react-dropdown-menu' lives in the bar")).toBe(false);
});

test('Radix DropdownMenu is imported only by the selection bar brick', () => {
  expect(linesWith(importsDropdownMenu, [OWNER])).toEqual([]);
});
