import { test, expect } from '@playwright/test';
import { LoginPage, LOGIN_ROUTE, seedUser } from './helpers';

test.describe('REQ-001 Login with valid credentials', () => {
  // REQ-001 | COND-001 | Positive | UI
  test('TC-001 Valid credentials log the user in', { tag: ['@smoke', '@p1'] }, async ({ page, request }) => {
    const data = { username: 'alice', password: 'Passw0rd!' };
    await seedUser(request, data);
    const login = new LoginPage(page);

    // 1. Open the login page
    await login.goto();
    await expect(login.username).toHaveValue('');
    await expect(login.password).toHaveValue('');

    // 2. Enter the test data and click "Login"
    await login.submitWith(data);
    await expect(page).not.toHaveURL(new RegExp(LOGIN_ROUTE)); // home page URL: assumption Q-004
    expect(await page.context().cookies()).not.toHaveLength(0);
  });
});
