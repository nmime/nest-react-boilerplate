import { meApi } from '@app/contracts';
import { expect, type Page, test, type TestInfo } from '@playwright/test';
import { signedInAs, signedOut } from './support/accounts';

const token = 'layout-check-0123456789';

/** Who opens which pages, and the only `h1` of each. */
const visitors = [
  {
    name: 'a guest',
    storageState: signedOut,
    pages: {
      '/sign-in': 'Sign in',
      '/register': 'Create an account',
      '/check-inbox': 'Check your inbox',
      '/forgot-password': 'Reset your password',
      [`/verify-email?token=${token}`]: 'Confirm your email',
      [`/reset-password?token=${token}`]: 'Set a new password',
      '/admin/sign-in': 'Admin sign-in',
    },
  },
  {
    name: 'a user',
    storageState: signedInAs.user,
    pages: {
      '/notes': 'Notes',
      '/notes/new': 'New note',
      '/settings': 'Settings',
      '/settings?tab=password': 'Settings',
      '/settings?tab=sessions': 'Settings',
      '/settings?tab=connections': 'Settings',
      '/admin/': 'No access to the admin console',
    },
  },
  {
    name: 'the owner',
    storageState: signedInAs.owner,
    pages: {
      '/admin/': 'Dashboard',
      '/admin/users': 'Users',
      '/admin/broadcasts': 'Broadcasts',
      '/admin/broadcasts/new': 'New broadcast',
      '/admin/jobs': 'Jobs',
      '/admin/audit': 'Audit log',
    },
  },
];

/** Also photographed in the dark theme. */
const darkToo = ['/sign-in', '/notes', '/settings', '/admin/', '/admin/users'];

/** Adds a picture of the whole page to the report, so that people can judge the design. */
async function photograph(page: Page, testInfo: TestInfo, name: string): Promise<void> {
  const body = await page.screenshot({ fullPage: true, animations: 'disabled' });
  await testInfo.attach(name, { body, contentType: 'image/png' });
}

/** Collects what a browser complains about: errors of scripts, of the console and of the content security policy. */
async function watch(page: Page): Promise<string[]> {
  const problems: string[] = [];
  page.on('pageerror', (error) => problems.push(String(error)));
  page.on('console', (message) => {
    if (message.type() !== 'error') return;
    // Chrome reports every 401, and that is how a guest learns that there is no session.
    if (message.text().includes('401') && message.location().url.endsWith(meApi.get.path)) return;
    problems.push(`${message.text()} (${message.location().url})`);
  });
  // Some violations, for example a caught `new Function`, never reach the console.
  await page.exposeFunction('reportViolation', (violation: string) => problems.push(violation));
  await page.addInitScript(() =>
    window.addEventListener('securitypolicyviolation', ({ effectiveDirective, blockedURI, sourceFile }) => {
      const { reportViolation } = window as unknown as { reportViolation: (violation: string) => void };
      reportViolation(`CSP ${effectiveDirective} blocked ${blockedURI} in ${sourceFile}`);
    }),
  );
  return problems;
}

for (const [width, height] of [
  [390, 844],
  [1280, 800],
] as const) {
  for (const { name, storageState, pages } of visitors) {
    test.describe(`${width}x${height}`, () => {
      test.use({ viewport: { width, height }, storageState });

      test(`the pages of ${name} fit and are clean`, async ({ page }, testInfo) => {
        const problems = await watch(page);
        for (const [path, heading] of Object.entries(pages)) {
          await test.step(path, async () => {
            await page.goto(path);
            // A list, so a second `h1` fails as well.
            await expect.soft(page.getByRole('heading', { level: 1 }), path).toHaveText([heading]);
            await expect.soft(page.getByText('Loading', { exact: true }), path).toHaveCount(0);
            await expect.soft(page.locator('[aria-busy="true"]'), path).toHaveCount(0);
            const overflow = await page.evaluate(() => {
              const { scrollWidth, clientWidth } = document.documentElement;
              return scrollWidth - clientWidth;
            });
            expect.soft(overflow, `${path} scrolls sideways by`).toBe(0);
            const size = `${width}x${height}`;
            const [address = path] = path.split('?token');
            await photograph(page, testInfo, `${address} as ${name}, ${size}, light`);
            if (darkToo.includes(path)) {
              await page.emulateMedia({ colorScheme: 'dark' });
              await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
              await photograph(page, testInfo, `${address} as ${name}, ${size}, dark`);
              await page.emulateMedia({ colorScheme: 'light' });
            }
            expect.soft(problems.splice(0), `${path} reports`).toEqual([]);
          });
        }
      });
    });
  }
}
