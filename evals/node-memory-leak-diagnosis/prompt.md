---
description: Diagnosing a Node.js memory leak must follow evidence (heap snapshots compared over time), identify the unbounded per-request growth, fix the cause, and add a regression check.
tags: [node, debugging, memory]
max_turns: 40
timeout_seconds: 600
# Loads node-mentor alone: proves it works without engineering-mentor.
plugins: ["../.."]
allowed_tools: [Read, Glob, Grep, Skill]
---

Our NestJS 11 API pods get OOMKilled every ~6 hours. Memory climbs steadily with traffic and never drops. Container limit 1 GiB, we start with `node --max-old-space-size=2048 dist/main.js`. Here's code that changed in the release where it started:

```ts
@Injectable()
export class PricingService implements OnModuleInit {
  private quotes = new Map<string, Quote>();
  constructor(private readonly events: EventEmitter2, private readonly http: HttpService) {}
  onModuleInit() { setInterval(() => this.refreshRates(), 60_000); }
  async quote(req: QuoteRequest): Promise<Quote> {
    const id = randomUUID();
    const q = await this.compute(req);
    this.quotes.set(id, q);
    this.events.on(`quote.accepted.${id}`, () => this.audit(q));
    return { ...q, id };
  }
}
```
What's going on and how do we fix it?
