import { test, expect } from '@playwright/test';
import { deleteUser, loginApi, LOGIN_ERROR, seedUser, setsCookie } from './helpers';

test.describe('REQ-002 Generic error on bad credentials', () => {
  // REQ-002 | COND-002 | Negative | API  (step 1 "open the login page" is not needed at API level)
  test('TC-002 Unknown username shows generic error', { tag: ['@regression', '@p1'] }, async ({ request }) => {
    const data = { username: 'ghost', password: 'Passw0rd!' };
    await deleteUser(request, data.username);

    const res = await loginApi(request, data);
    expect(res.ok()).toBe(false);
    expect(await res.text()).toContain(LOGIN_ERROR);
    expect(setsCookie(res)).toBe(false);
  });

  // REQ-002, REQ-001 | COND-002 | Negative | API
  test('TC-003 Wrong password shows the same generic error', { tag: ['@regression', '@p1'] }, async ({ request }) => {
    const data = { username: 'alice3', password: 'Wrong123!' };
    await seedUser(request, { username: data.username, password: 'Passw0rd!' });

    const res = await loginApi(request, data);
    expect(res.ok()).toBe(false);
    expect(await res.text()).toContain(LOGIN_ERROR);
    expect(setsCookie(res)).toBe(false);
  });
});
