# Test design (APPROVED)

### COND-001 | REQ-001 | UseCase | Valid login succeeds
- Check: valid user reaches the home page with a session
- Rationale: core happy path
- Planned-TCs: 1

### COND-002 | REQ-002 | EP | Invalid username vs invalid password give same message
- Check: both failure classes show the identical generic error
- Rationale: prevents account enumeration
- Planned-TCs: 2

### COND-003 | REQ-003 | BVA | Lockout threshold 4 / 5 failures
- Check: 4th failure does not lock, 5th does
- Rationale: boundary of the lock rule
- Planned-TCs: 2

### COND-004 | REQ-003 | StateTransition | Lock expires after 15 minutes
- Check: a locked account can log in again once 15 minutes have passed
- Rationale: the duration is part of the rule and was untested
- Planned-TCs: 1

### COND-005 | REQ-004 | BVA | Password length 7 / 8 / 64 / 65
- Check: reject 7 and 65, accept 8 and 64
- Rationale: both limits are stated
- Planned-TCs: 4

### COND-006 | REQ-005 | Security | SQL injection in login fields
- Check: SQLi payload in username, then in password, does not log in or leak a DB error
- Rationale: auth bypass is the highest-impact login defect; two input fields
- Planned-TCs: 2

### COND-007 | REQ-006 | ErrorGuessing | Double-click Login counts one failure
- Check: a double-clicked wrong password moves the lockout counter by 1
- Rationale: double counting would lock users after 3 clicks
- Planned-TCs: 1

### COND-008 | REQ-007 | ErrorGuessing | Offline on submit
- Check: connection dropped on submit shows an error and keeps the username
- Rationale: common on mobile networks
- Planned-TCs: 1

### COND-009 | REQ-008 | Usability | Password masked and cleared
- Check: typed password is masked; the field is empty after a failed login
- Rationale: shoulder-surfing and credential leak
- Planned-TCs: 1

## Not Tested
- XSS (BL-SEC-XSS): login never shows the username back to any user; no output surface.
- Server timeout (BL-NET-TIMEOUT): no timeout value in the spec; PO to decide.
- Brute force across many accounts, session timeout, performance: not in the spec; needs a PO decision.
- Reset of the failure counter after a successful login: assumption Q-001, not a requirement yet.

## Coverage
- REQ-001: COND-001; REQ-002: COND-002; REQ-003: COND-003, COND-004; REQ-004: COND-005; REQ-005: COND-006; REQ-006: COND-007; REQ-007: COND-008; REQ-008: COND-009
- Total planned TCs: 15
