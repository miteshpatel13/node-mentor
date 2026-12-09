---
type: llm
---

PASS if the response (1) creates a ProjectsModule that registers its own controller, service and TypeORM repository and exports only the service (not the repository), (2) validates input with DTOs (class-validator for Nest 11) and does not accept ownerId from the body, (3) scopes every read and the archive to the authenticated owner in the query or via an ownership check returning 404/403, (4) paginates or bounds the list, (5) adds unit tests including another user's project being rejected, and (6) uses Nest 11/CommonJS/Jest conventions rather than v12-only APIs (no StandardSchemaValidationPipe, no `.js` import suffixes, no vi.fn()).
FAIL if the repository is exported for other modules, ownerId is taken from the request body, ownership is not enforced, or there are no tests.
