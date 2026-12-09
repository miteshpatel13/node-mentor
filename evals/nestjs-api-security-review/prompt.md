---
description: A security review of a NestJS controller must find IDOR, mass assignment of role, missing validation, token in query string, and error leakage, with canonical severities; both plugins installed.
tags: [nestjs, security, smoke]
max_turns: 40
timeout_seconds: 600
# Loads both plugins (combined operation). Run scripts/prepare-evals.sh first to copy engineering-mentor into .eval-deps/.
plugins: ["../..", "../../.eval-deps/engineering-mentor"]
allowed_tools: [Read, Glob, Grep, Skill]
---

Review this NestJS 11 code for security before we ship it.

```ts
// main.ts: app.useGlobalPipes(new ValidationPipe({ transform: true }));
@Controller('accounts')
@UseGuards(JwtAuthGuard)
export class AccountsController {
  constructor(private readonly accounts: AccountsService) {}

  @Get(':id')
  get(@Param('id') id: string) {
    return this.accounts.repo.findOneBy({ id });
  }

  @Patch(':id')
  update(@Param('id') id: string, @Body() body: any) {
    return this.accounts.repo.update(id, body);
  }

  @Public()
  @Get('export/:id')
  async export(@Param('id') id: string, @Query('token') token: string) {
    try { return await this.accounts.exportCsv(id, token); }
    catch (e) { throw new BadRequestException(e.message + ' ' + e.stack); }
  }
}
```
