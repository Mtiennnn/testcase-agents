# Test cases

### TC-001 | Valid credentials log the user in
- REQ: REQ-001
- Cond: COND-001
- Type: Positive
- Priority: P1
- Technique: UseCase
- Suite: Smoke
- Automation: Auto
- Level: UI
- Preconditions: Active user "alice" with password "Passw0rd!"
- Test data: username=alice; password=Passw0rd!
- Steps:
  1. Open the login page
  2. Enter the test data and click "Login"
- Expected:
  1. Login form is shown with empty username and password fields
  2. The signed-in home page opens and a session is created

### TC-002 | Unknown username shows generic error
- REQ: REQ-002
- Cond: COND-002
- Type: Negative
- Priority: P1
- Technique: EP
- Suite: Regression
- Automation: Auto
- Level: API
- Automation note: stable rule
- Preconditions: No user "ghost" exists
- Test data: username=ghost; password=Passw0rd!
- Steps:
  1. Open the login page
  2. Enter the test data and click "Login"
- Expected:
  1. Login form is shown with empty fields
  2. Error "Invalid username or password" is shown; user is not signed in

### TC-003 | Wrong password shows the same generic error
- REQ: REQ-002, REQ-001
- Cond: COND-002
- Type: Negative
- Priority: P1
- Technique: EP
- Suite: Regression
- Automation: Auto
- Level: API
- Automation note: stable rule
- Preconditions: Active user "alice3" with password "Passw0rd!"
- Test data: username=alice3; password=Wrong123!
- Steps:
  1. Open the login page
  2. Enter the test data and click "Login"
- Expected:
  1. Login form is shown with empty fields
  2. Error text is exactly "Invalid username or password" (same text as for an unknown username); user is not signed in

### TC-004 | 4th consecutive failure does not lock the account
- REQ: REQ-003
- Cond: COND-003
- Type: Boundary
- Priority: P2
- Technique: BVA
- Suite: Functional
- Automation: Auto
- Level: API
- Automation note: counter boundary, resettable data
- Preconditions: Active user "bob", 0 failed attempts
- Test data: username=bob; password=Wrong123!
- Steps:
  1. Submit the test data 4 times
  2. Submit username=bob; password=Passw0rd! once
- Expected:
  1. Each attempt shows "Invalid username or password"
  2. Login succeeds and the signed-in home page opens

### TC-005 | 5th consecutive failure locks the account for 15 minutes
- REQ: REQ-003
- Cond: COND-003
- Type: Boundary
- Priority: P1
- Technique: BVA
- Suite: Regression
- Automation: Later
- Level: API
- Automation note: locked message still unknown (Q-002)
- Preconditions: Active user "carol", 0 failed attempts
- Test data: username=carol; password=Wrong123!
- Steps:
  1. Submit the test data 5 times
  2. Submit username=carol; password=Passw0rd!
- Expected:
  1. The 5th attempt shows the account-locked message [TBD-Q002]
  2. Login is rejected with [TBD-Q002]; no session is created

### TC-006 | Locked account can log in after the lock period
- REQ: REQ-003
- Cond: COND-004
- Type: Positive
- Priority: P1
- Technique: StateTransition
- Suite: Regression
- Automation: Auto
- Level: API
- Automation note: needs a controllable clock in the test environment
- Preconditions: User "dave" was locked by 5 failed attempts
- Test data: username=dave; password=Passw0rd!; clock moved +15 min
- Steps:
  1. Move the test clock 15 minutes past the lock time
  2. Submit the test data
- Expected:
  1. The clock shows lock time + 15 minutes
  2. Login succeeds and a session is created

### TC-007 | Too short: 7-character password rejected
- REQ: REQ-004
- Cond: COND-005
- Type: Boundary
- Priority: P2
- Technique: BVA
- Suite: Functional
- Automation: Auto
- Level: API
- Automation note: data-driven length check
- Preconditions: No user "len7" exists
- Test data: username=len7; password=Aa1!Aa1
- Steps:
  1. Send the sign-up request with the test data
- Expected:
  1. The request is rejected and no account len7 exists

### TC-008 | Minimum length 8 is allowed at sign-up
- REQ: REQ-004
- Cond: COND-005
- Type: Boundary
- Priority: P2
- Technique: BVA
- Suite: Functional
- Automation: Auto
- Level: API
- Automation note: data-driven length check
- Preconditions: No user "len8" exists
- Test data: username=len8; password=Aa1!Aa1!
- Steps:
  1. Send the sign-up request with the test data
- Expected:
  1. The account len8 is created

### TC-009 | Longest valid password (64) creates the account
- REQ: REQ-004
- Cond: COND-005
- Type: Boundary
- Priority: P2
- Technique: BVA
- Suite: Functional
- Automation: Auto
- Level: API
- Automation note: data-driven length check
- Preconditions: No user "len64" exists
- Test data: username=len64; password=Aa1!Aa1!Aa1!Aa1!Aa1!Aa1!Aa1!Aa1!Aa1!Aa1!Aa1!Aa1!Aa1!Aa1!Aa1!Aa1!
- Steps:
  1. Send the sign-up request with the test data
- Expected:
  1. The account len64 is created

### TC-010 | Over the limit by one: 65 is refused
- REQ: REQ-004
- Cond: COND-005
- Type: Boundary
- Priority: P2
- Technique: BVA
- Suite: Functional
- Automation: Auto
- Level: API
- Automation note: data-driven length check
- Preconditions: No user "len65" exists
- Test data: username=len65; password=Aa1!Aa1!Aa1!Aa1!Aa1!Aa1!Aa1!Aa1!Aa1!Aa1!Aa1!Aa1!Aa1!Aa1!Aa1!Aa1!A
- Steps:
  1. Send the sign-up request with the test data
- Expected:
  1. The request is rejected and no account len65 exists

### TC-011 | SQL injection in username does not log in
- REQ: REQ-005
- Cond: COND-006
- Type: Security
- Priority: P1
- Technique: Security
- Suite: Regression
- Automation: Auto
- Level: API
- Preconditions: Active user "erin" with password "Passw0rd!"
- Test data: username=' OR '1'='1' --; password=anything
- Steps:
  1. Send the login request with the test data
- Expected:
  1. Login is rejected with "Invalid username or password"; no session is created; response has no SQL error or stack trace

### TC-012 | SQL injection in password does not log in
- REQ: REQ-005
- Cond: COND-006
- Type: Security
- Priority: P1
- Technique: Security
- Suite: Regression
- Automation: Auto
- Level: API
- Preconditions: Active user "frank" with password "Passw0rd!"
- Test data: username=frank; password=' OR '1'='1
- Steps:
  1. Send the login request with the test data
- Expected:
  1. frank is not signed in: "Invalid username or password" is shown, no session cookie is set, response has no SQL error or stack trace

### TC-013 | Double-clicked wrong password counts as one failure
- REQ: REQ-006
- Cond: COND-007
- Type: Network
- Priority: P1
- Technique: ErrorGuessing
- Suite: Regression
- Automation: Auto
- Level: UI
- Preconditions: Active user "gina", 0 failed attempts
- Test data: username=gina; password=Wrong123!
- Steps:
  1. Enter the test data and double-click "Login"
  2. Submit the test data 3 more times (single click)
  3. Submit username=gina; password=Passw0rd!
- Expected:
  1. Exactly one login request is sent; "Invalid username or password" is shown once
  3. Login succeeds (4 failures recorded, below the lock threshold of 5)

### TC-014 | Connection lost on submit keeps the username
- REQ: REQ-007
- Cond: COND-008
- Type: Network
- Priority: P2
- Technique: ErrorGuessing
- Suite: Functional
- Automation: Later
- Level: UI
- Automation note: offline message unknown (Q-005); then automate with browser offline mode
- Preconditions: Active user "hana"; login page open
- Test data: username=hana; password=Passw0rd!
- Steps:
  1. Enter the test data
  2. Switch the browser to offline mode and click "Login"
- Expected:
  2. Error [TBD-Q005] is shown; username field still contains hana; no session is created

### TC-015 | Password is masked and cleared after a failed login
- REQ: REQ-008
- Cond: COND-009
- Type: UI
- Priority: P2
- Technique: Usability
- Suite: Functional
- Automation: Auto
- Level: UI
- Preconditions: Active user "ivan"; login page open
- Test data: username=ivan; password=Wrong123!
- Steps:
  1. Type the test password into the password field
  2. Click "Login"
- Expected:
  1. The field shows mask characters only and has type=password
  2. "Invalid username or password" is shown; the password field is empty; username field still contains ivan
