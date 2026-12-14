# Requirements (APPROVED)

### REQ-001 — Login with valid credentials
- Source: §1 "Users log in with username + password."
- Risk: High
- Statement: The system shall authenticate a user who submits a valid username and password.
- Scope: in

### REQ-002 — Generic error on bad credentials
- Source: §2 "Wrong credentials show the generic error"
- Risk: High
- Statement: The system shall show "Invalid username or password" for any failed login, without revealing which field was wrong.
- Scope: in

### REQ-003 — Lockout after 5 failures
- Source: §3 "After 5 consecutive failed attempts the account is locked for 15 minutes."
- Risk: High
- Statement: The system shall lock an account for 15 minutes after 5 consecutive failed logins.
- Scope: in

### REQ-004 — Password length when set
- Source: §4 "Password length must be 8-64 characters when set."
- Risk: Medium
- Statement: The system shall accept a new password only if it is 8 to 64 characters long.
- Scope: in

### REQ-005 — Login fields resist SQL injection
- Source: Baseline BL-SEC-SQLI
- Risk: High
- Statement: The system shall treat SQL syntax in username or password as plain data, with no login bypass and no DB error in the response.
- Scope: in

### REQ-006 — Double submit counts once
- Source: Baseline BL-NET-DOUBLE
- Risk: High
- Statement: The system shall process a double-clicked Login as one attempt, so a double-clicked wrong password adds one failure, not two.
- Scope: in

### REQ-007 — Connection lost during login
- Source: Baseline BL-NET-OFFLINE
- Risk: Medium
- Statement: The system shall show an error and keep the entered username when the connection is lost on submit.
- Scope: in

### REQ-008 — Password is masked
- Source: Baseline BL-UI-MASK
- Risk: Medium
- Statement: The system shall mask the password field and clear it after a failed login.
- Scope: in

## Open Questions
- Q-001 [NON-BLOCKING] Does a successful login reset the failure counter?  → Assumption: yes
- Q-002 [NON-BLOCKING] What is the exact account-locked message?  → Assumption: unknown, mark as TBD
- Q-003 [NON-BLOCKING] Where is a password set (sign-up, change, reset) and what error is shown?  → Assumption: sign-up form, message unknown
- Q-004 [NON-BLOCKING] Which page does a successful login open?  → Assumption: the signed-in home page
- Q-005 [NON-BLOCKING] What is the exact offline error message?  → Assumption: unknown, mark as TBD
