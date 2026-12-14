import { test, expect } from '@playwright/test';
import { deleteUser, loginApi, signupApi } from './helpers';

// Boundary values copied from 03-testcases.md (7 / 8 / 64 / 65 characters).
const P8 = 'Aa1!Aa1!';
const P64 = P8.repeat(8);

test.describe('REQ-004 Password length when set', () => {
  // REQ-004 | COND-005 | Boundary | API
  test('TC-007 Too short: 7-character password rejected', { tag: ['@p2'] }, async ({ request }) => {
    const data = { username: 'len7', password: 'Aa1!Aa1' };
    expect(data.password).toHaveLength(7);
    await deleteUser(request, data.username);

    const res = await signupApi(request, data);
    expect(res.ok()).toBe(false);
    expect((await loginApi(request, data)).ok()).toBe(false); // no account len7 exists
  });

  // REQ-004 | COND-005 | Boundary | API
  test('TC-008 Minimum length 8 is allowed at sign-up', { tag: ['@p2'] }, async ({ request }) => {
    const data = { username: 'len8', password: P8 };
    expect(data.password).toHaveLength(8);
    await deleteUser(request, data.username);

    expect((await signupApi(request, data)).ok()).toBe(true);
    expect((await loginApi(request, data)).ok()).toBe(true); // account len8 is created
  });

  // REQ-004 | COND-005 | Boundary | API
  test('TC-009 Longest valid password (64) creates the account', { tag: ['@p2'] }, async ({ request }) => {
    const data = { username: 'len64', password: P64 };
    expect(data.password).toHaveLength(64);
    await deleteUser(request, data.username);

    expect((await signupApi(request, data)).ok()).toBe(true);
    expect((await loginApi(request, data)).ok()).toBe(true);
  });

  // REQ-004 | COND-005 | Boundary | API
  test('TC-010 Over the limit by one: 65 is refused', { tag: ['@p2'] }, async ({ request }) => {
    const data = { username: 'len65', password: P64 + 'A' };
    expect(data.password).toHaveLength(65);
    await deleteUser(request, data.username);

    expect((await signupApi(request, data)).ok()).toBe(false);
    expect((await loginApi(request, data)).ok()).toBe(false);
  });
});
