import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

/*
 * Owner, 23 Dec 2026: the spacing and the sizes changed from one view or edit page to the next. What every record page
 * shares is now written once, and a page that goes its own way again fails here. jsdom draws no layout, so these read
 * the stylesheets; the sizes and the gaps themselves were measured in a browser.
 */
const SRC = resolve(__dirname, '../src');

/**
 * Reads one stylesheet without its comments.
 *
 * @param path - The file, from the src folder.
 * @returns The rules, with one kind of line ending.
 */
const sheet = (path: string) => readFileSync(join(SRC, path), 'utf8').replaceAll('\r\n', '\n').replace(/\/\*[\s\S]*?\*\//g, '');

describe('the label-and-value pairs of a record', () => {
  it.each([
    ['a user', 'customers/Customers', 'facts', 'grid'],
    ['a dog', 'dogs/Dogs', 'facts', 'grid'],
    ['the owner beside a dog being edited', 'dogs/DogEdit', 'facts', 'rows'],
    ['a space', 'spaces/Spaces', 'facts', 'grid'],
    ['the side cards of a space', 'spaces/Spaces', 'factsRows', 'rows'],
    ['a booking', 'bookings/Bookings', 'facts', 'grid'],
    ['the visit of a booking', 'bookings/Bookings', 'visitFacts', 'grid'],
    ['the host and the guest of a booking', 'bookings/Bookings', 'partyFacts', 'rows'],
    ['the host of a payment', 'bookings/Bookings', 'factsGrid', 'grid'],
    ['the bank account in a payment popup', 'finance/Finance', 'bankFacts', 'grid'],
    ['a review', 'reviews/Reviews', 'facts', 'rows'],
    ['a coupon', 'coupons/Coupons', 'facts', 'grid'],
    ['a gift card', 'gift-cards/GiftCards', 'facts', 'grid'],
    ['a space alert', 'space-alerts/SpaceAlerts', 'facts', 'grid'],
    ['a media item', 'media/Media', 'facts', 'grid'],
    ['an injury report', 'incidents/IncidentReport', 'overview', 'grid'],
    ['the guest of an injury report', 'incidents/IncidentReport', 'guest', 'grid'],
    ['a log entry', 'logs/Logs', 'facts', 'grid'],
  ])('%s takes the shared style and gives its labels and values no size or colour of its own', (_page, file, name, style) => {
    const css = sheet(`modules/${file}.module.css`);
    expect(css).toMatch(new RegExp(`\\.${name}\\s*\\{[^}]*composes:\\s*${style} from ['"]\\.\\./\\.\\./components/ui/Facts\\.module\\.css['"]`));
    const own = [...css.matchAll(new RegExp(`\\.${name}\\b[^{},]*\\b(?:dt|dd)\\s*\\{([^}]*)\\}`, 'g'))].map((match) => match[1]).join(' ');
    expect(own).not.toMatch(/font-size|font-weight|(?:^|[\s;])color:/);
  });
});

/** Heights that belong to something other than a button or a field, each with what it is. */
const MEANT: Record<string, string> = {
  'components/common/ConfirmDialog .icon': 'a round picture',
  'components/common/Lightbox .control': 'an arrow over a photo',
  'components/layout/Sidebar .collapsed .link': 'the menu',
  'components/ui/Button .lg': 'the large button',
  'modules/auth/SignInPage .lockupLogo': 'the logo',
  'modules/auth/SignInPage .input': 'the sign-in page has one large form',
  'modules/auth/SignInPage .button': 'the sign-in page has one large form',
  'modules/bookings/BookingCalendar .monthLine': 'the heading of the calendar',
  'modules/bookings/Bookings .dogPhoto': 'a photo',
  'modules/bookings/Bookings .paymentFacts > div': 'a row of a list',
  'modules/chat/ChatWorkspace .listPager': 'the foot of the conversation list',
  'modules/chat/ChatWorkspace .threadAvatar': 'a photo',
  'modules/customers/Customers .toggle': 'the track of a switch',
  'modules/dogs/Dogs .thumb': 'a photo',
  'modules/logs/Logs .technical > summary': 'the heading of a folded section',
  'modules/reviews/Reviews .editStar': 'a star',
  'modules/spaces/ReviewChanges .table thead th': 'a table heading',
};

/**
 * Lists every fixed height of 38 to 50 px that applies on a desktop screen: a control there takes
 * `--control-height`, which is already taller for a finger and on a narrow screen.
 *
 * @param file - The stylesheet, from the src folder.
 * @returns "file selector" for each one found.
 */
function fixedHeights(file: string): string[] {
  const found: string[] = [];
  const open: string[] = [];
  let text = '';
  for (const letter of sheet(file)) {
    if (letter === '{') { open.push(text.trim().replace(/\s+/g, ' ')); text = ''; }
    else if (letter === '}') {
      const selector = open.pop() ?? '';
      const small = open.some((block) => /pointer: ?coarse|max-width/.test(block));
      if (!small && /(?:^|[\s;])(?:min-)?height: ?(?:3[89]|4\d|50)px/.test(text)) found.push(`${file.replace('.module.css', '')} ${selector}`);
      text = '';
    } else if (letter === ';' && !open.length) text = '';
    else text += letter;
  }
  return found;
}

it('a button or a field has no fixed height of its own on a desktop screen', () => {
  const files = readdirSync(SRC, { recursive: true, encoding: 'utf8' }).map((file) => file.replaceAll('\\', '/'))
    /* The page builder is an editor with its own dense rows and icon tabs. */
    .filter((file) => file.endsWith('.module.css') && !file.startsWith('modules/builder/'));
  expect(files.length).toBeGreaterThan(40);
  expect(files.flatMap(fixedHeights).filter((place) => !(place in MEANT))).toEqual([]);
});

it('the name of a group of choices starts at the same edge as every other label', () => {
  expect(sheet('styles/global.css')).toMatch(/legend\s*\{[^}]*padding: 0;/);
});

it('a long title wraps beside the Back arrow: only the words wrap, never the row that holds the arrow', () => {
  const css = sheet('components/ui/PageHead.module.css');
  expect(css.match(/\n\.titleRow\s*\{([^}]*)\}/)?.[1]).not.toMatch(/flex-wrap/);
  expect(css.match(/\n\.titleText\s*\{([^}]*)\}/)?.[1]).toMatch(/flex: 1;[^}]*flex-wrap: wrap;[^}]*min-width: 0;/);
});
