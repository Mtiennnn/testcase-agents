import { test, expect } from '@playwright/test';
import { advanceServerClock, lockUser, loginApi, LOGIN_ERROR, seedUser, setsCookie } from './helpers';

test.describe('REQ-003 Lockout after 5 failures', () => {
  // REQ-003 | COND-003 | Boundary | API
  test('TC-004 4th consecutive failure does not lock the account', { tag: ['@p2'] }, async ({ request }) => {
    const data = { username: 'bob', password: 'Wrong123!' };
    await seedUser(request, { username: data.username, password: 'Passw0rd!' });

    // 1. Submit the test data 4 times
    for (let i = 1; i <= 4; i++) {
      const res = await loginApi(request, data);
      expect(await res.text(), `attempt ${i}`).toContain(LOGIN_ERROR);
    }

    // 2. Submit the correct password once
    const ok = await loginApi(request, { username: data.username, password: 'Passw0rd!' });
    expect(ok.ok()).toBe(true);
    expect(setsCookie(ok)).toBe(true);
  });

  // REQ-003 | COND-003 | Boundary | API | Automation: Later
  test.fixme('TC-005 5th consecutive failure locks the account for 15 minutes', async () => {
    // Blocked by [TBD-Q002]: the account-locked message is not defined yet.
    // 1. Submit username=carol; password=Wrong123! 5 times -> 5th shows the locked message
    // 2. Submit username=carol; password=Passw0rd! -> rejected with the locked message, no session
  });

  // REQ-003 | COND-004 | Positive | API
  test('TC-006 Locked account can log in after the lock period', { tag: ['@regression', '@p1'] }, async ({ request }) => {
    const data = { username: 'dave', password: 'Passw0rd!' };
    await seedUser(request, data);
    await lockUser(request, data);

    // 1. Move the test clock 15 minutes past the lock time
    await advanceServerClock(request, 15);

    // 2. Submit the test data
    const res = await loginApi(request, data);
    expect(res.ok()).toBe(true);
    expect(setsCookie(res)).toBe(true);
  });
});
