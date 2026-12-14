import { test, expect } from '@playwright/test';
import { expectNoServerLeak, loginApi, LOGIN_ERROR, seedUser, setsCookie } from './helpers';

test.describe('REQ-005 Login fields resist SQL injection', () => {
  // REQ-005 | COND-006 | Security | API
  test('TC-011 SQL injection in username does not log in', { tag: ['@regression', '@p1'] }, async ({ request }) => {
    await seedUser(request, { username: 'erin', password: 'Passw0rd!' });
    const data = { username: "' OR '1'='1' --", password: 'anything' };

    const res = await loginApi(request, data);
    expect(res.ok()).toBe(false);
    expect(await res.text()).toContain(LOGIN_ERROR);
    expect(setsCookie(res)).toBe(false);
    await expectNoServerLeak(res);
  });

  // REQ-005 | COND-006 | Security | API
  test('TC-012 SQL injection in password does not log in', { tag: ['@regression', '@p1'] }, async ({ request }) => {
    const data = { username: 'frank', password: "' OR '1'='1" };
    await seedUser(request, { username: data.username, password: 'Passw0rd!' });

    const res = await loginApi(request, data);
    expect(res.ok()).toBe(false);
    expect(await res.text()).toContain(LOGIN_ERROR);
    expect(setsCookie(res)).toBe(false);
    await expectNoServerLeak(res);
  });
});
