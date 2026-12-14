import { test, expect } from '@playwright/test';
import { LoginPage, LOGIN_ERROR, seedUser } from './helpers';

test.describe('REQ-008 Password is masked', () => {
  // REQ-008 | COND-009 | UI | UI
  test('TC-015 Password is masked and cleared after a failed login', { tag: ['@p2'] }, async ({ page, request }) => {
    const data = { username: 'ivan', password: 'Wrong123!' };
    await seedUser(request, { username: data.username, password: 'Passw0rd!' });
    const login = new LoginPage(page);
    await login.goto();
    await login.username.fill(data.username);

    // 1. Type the test password into the password field
    await login.password.fill(data.password);
    await expect(login.password).toHaveAttribute('type', 'password');

    // 2. Click "Login"
    await login.submit.click();
    await expect(page.getByText(LOGIN_ERROR)).toBeVisible();
    await expect(login.password).toHaveValue('');
    await expect(login.username).toHaveValue(data.username);
  });
});
