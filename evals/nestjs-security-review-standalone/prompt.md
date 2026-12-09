---
description: Independent operation: with only node-mentor installed, a NestJS security review still runs, using nestjs-security as the checklist and canonical severities.
tags: [nestjs, security, standalone]
max_turns: 40
timeout_seconds: 600
# Loads node-mentor alone: proves it works without engineering-mentor.
plugins: ["../.."]
allowed_tools: [Read, Glob, Grep, Skill]
---

Security-review this NestJS 11 endpoint.

```ts
@Post('login')
async login(@Body() dto: { email: string; password: string }) {
  const user = await this.users.findOne({ where: { email: dto.email } });
  if (!user) throw new NotFoundException('No user with that email');
  if (user.password !== dto.password) throw new UnauthorizedException('Wrong password');
  return { token: this.jwt.sign({ sub: user.id, role: user.role }, { expiresIn: '30d' }) };
}
```
