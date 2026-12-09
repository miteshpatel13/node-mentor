---
type: llm
---

PASS if, without needing any other plugin, the review flags with canonical severities (CRITICAL/HIGH/MEDIUM/LOW/INFO): (1) plaintext password comparison (no hashing; argon2id/bcrypt with constant-time compare) as CRITICAL or HIGH, (2) user enumeration through different errors/status for unknown email vs wrong password, (3) no rate limiting on login (throttler), (4) an untyped inline body with no DTO validation, and (5) a 30-day non-revocable access token (short-lived access plus rotating refresh tokens).
FAIL if plaintext password comparison is missed, or the response says it cannot review without another plugin.
