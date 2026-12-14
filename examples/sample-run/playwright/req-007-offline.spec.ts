import { test } from '@playwright/test';

test.describe('REQ-007 Connection lost during login', () => {
  // REQ-007 | COND-008 | Network | UI | Automation: Later
  test.fixme('TC-014 Connection lost on submit keeps the username', async () => {
    // Blocked by [TBD-Q005]: the offline error message is not defined yet.
    // Plan once answered:
    // 1. Fill username=hana; password=Passw0rd!
    // 2. await context.setOffline(true); click "Login"
    //    -> error <Q-005 answer> is shown; username still "hana"; no session cookie
  });
});
