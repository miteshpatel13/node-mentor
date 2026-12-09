---
type: llm
---

PASS if the review reports, with only the labels CRITICAL/HIGH/MEDIUM/LOW/INFO: (1) IDOR on GET and PATCH: no ownership check, marked CRITICAL or HIGH, (2) mass assignment: `@Body() body: any` passed to update allows changing role/balance/ownerId, CRITICAL or HIGH, with a DTO plus whitelist/forbidNonWhitelisted as the fix, (3) ValidationPipe missing whitelist/forbidNonWhitelisted, (4) token in the query string on a public route (logged, leaks) with a better mechanism, (5) error message and stack returned to the client, and (6) direct repository access from the controller bypassing the service layer.
FAIL if IDOR or mass assignment is missed, or non-canonical severity labels are used.
