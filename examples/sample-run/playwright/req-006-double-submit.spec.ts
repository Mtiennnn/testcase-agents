import { test, expect } from '@playwright/test';
import { API, LoginPage, LOGIN_ERROR, LOGIN_ROUTE, seedUser } from './helpers';

test.describe('REQ-006 Double submit counts once', () => {
  // REQ-006 | COND-007 | Network | UI
  test('TC-013 Double-clicked wrong password counts as one failure', { tag: ['@regression', '@p1'] }, async ({ page, request }) => {
    const data = { username: 'gina', password: 'Wrong123!' };
    await seedUser(request, { username: data.username, password: 'Passw0rd!' });
    const login = new LoginPage(page);
    let loginCalls = 0;
    page.on('request', (r) => {
      if (r.method() === 'POST' && r.url().includes(API.login)) loginCalls++;
    });

    // 1. Enter the test data and double-click "Login"
    await login.goto();
    await login.username.fill(data.username);
    await login.password.fill(data.password);
    await Promise.all([page.waitForResponse((r) => r.url().includes(API.login)), login.submit.dblclick()]);
    await expect(page.getByText(LOGIN_ERROR)).toHaveCount(1);
    expect(loginCalls).toBe(1);

    // 2. Submit the test data 3 more times (single click)
    for (let i = 0; i < 3; i++) await login.submitWith(data);

    // 3. Submit the correct password: 4 failures recorded, below the lock threshold of 5
    await login.submitWith({ username: data.username, password: 'Passw0rd!' });
    await expect(page).not.toHaveURL(new RegExp(LOGIN_ROUTE));
  });
});
