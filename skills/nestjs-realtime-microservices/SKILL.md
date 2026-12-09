---
name: nestjs-realtime-microservices
description: Build and review real-time and distributed communication in NestJS — WebSocket gateways with Socket.IO (authentication at handshake, rooms, per-message authorization, validation pipes, horizontal scaling with the Redis adapter, sticky sessions, backpressure), microservice transports (TCP, Redis, NATS, RabbitMQ, Kafka, gRPC; message vs event patterns, timeouts, retries, idempotent consumers, hybrid apps), and GraphQL subscriptions. Use when adding a gateway or real-time feature, scaling Socket.IO across instances, splitting a service into microservices, or debugging lost, duplicated or slow messages.
argument-hint: "[gateway, transport, or messaging problem]"
---

# NestJS Real-time and Microservices

> **Resource paths:** Node Mentor file paths in this skill (`context/…`, `docs/…`, `scripts/…`) are relative to the Node Mentor plugin root, not the project being worked on. In Claude Code the plugin root is `${CLAUDE_PLUGIN_ROOT}`, so read and run those files from there (for example `node ${CLAUDE_PLUGIN_ROOT}/scripts/nestjs-docs-search.mjs`). If the variable is not set, the plugin root is two directories above this skill's folder.

## Purpose

Make message-driven Nest code behave correctly across many instances and unreliable networks. Real-time and microservice features work on one laptop and fail in production in the same ways: sockets connected to a different instance than the one emitting, unauthenticated message handlers, request-response calls without timeouts, consumers that process a redelivered message twice, and memory growing with connection count.

## Scope

**In scope:** `@WebSocketGateway`, Socket.IO and ws adapters; handshake authentication; rooms and namespaces; guards, pipes, interceptors and filters for gateways; the Redis adapter and sticky sessions; client reconnect behavior; microservice transports and `ClientProxy`; `@MessagePattern` vs `@EventPattern`; acknowledgements, timeouts and retries; hybrid HTTP + microservice apps; GraphQL subscriptions transport choice.

**Out of scope:** BullMQ job queues (`nestjs-redis-queues`); HTTP API security in general (`nestjs-security`); service-boundary design as an architecture question (`engineering-mentor:architecture-review` when installed); third-party webhooks (`nestjs-security`, `engineering-mentor:third-party-integration` when installed).

## When to Use

- Adding chat, notifications, live dashboards or presence over WebSockets.
- Running a gateway on more than one instance; clients missing events after scaling out.
- Introducing a transport between Nest services; choosing request-response vs events.
- Lost, duplicated or out-of-order messages; hanging `send()` calls; socket memory growth.

## Official Documentation

Retrieve with `node ${CLAUDE_PLUGIN_ROOT}/scripts/nestjs-docs-search.mjs "<terms>" --project .`.

| Topic | v12 | v11 |
|---|---|---|
| Gateways | `v12:websockets/gateways.md` | `v11:websockets/gateways.md` |
| Adapters (Redis adapter, ws) | `v12:websockets/adapter.md` | `v11:websockets/adapter.md` |
| Gateway guards, pipes, interceptors, filters | `v12:websockets/guards.md`, `v12:websockets/pipes.md`, `v12:websockets/interceptors.md`, `v12:websockets/exception-filters.md` | `v11:websockets/guards.md`, `v11:websockets/pipes.md`, `v11:websockets/interceptors.md`, `v11:websockets/exception-filters.md` |
| Microservices overview, patterns, `ClientProxy` | `v12:microservices/basics.md` | `v11:microservices/basics.md` |
| Redis, NATS, RabbitMQ, Kafka, gRPC, MQTT transports | `v12:microservices/redis.md`, `v12:microservices/nats.md`, `v12:microservices/rabbitmq.md`, `v12:microservices/kafka.md`, `v12:microservices/grpc.md`, `v12:microservices/mqtt.md` | `v11:microservices/redis.md`, `v11:microservices/nats.md`, `v11:microservices/rabbitmq.md`, `v11:microservices/kafka.md`, `v11:microservices/grpc.md`, `v11:microservices/mqtt.md` |
| Custom transport | `v12:microservices/custom-transport.md` | `v11:microservices/custom-transport.md` |
| Hybrid application | `v12:faq/hybrid-application.md` | `v11:faq/hybrid-application.md` |
| GraphQL subscriptions | `v12:graphql/subscriptions.md` | `v11:graphql/subscriptions.md` |
| Real-time chat tutorial | `v12:tutorials/realtime-chat.md` | — |
| RabbitMQ microservices tutorial (retries, DLQ, idempotent consumers) | `v12:tutorials/microservices-rabbitmq.md` | — |
| Server-sent events (one-way alternative) | `v12:http/server-sent-events.md` | `v11:techniques/server-sent-events.md` |

## Implementation Guidelines

**WebSockets / Socket.IO**
1. Choose the simplest channel: one-way server → client updates often fit **SSE** (plain HTTP, works with existing auth and proxies). Use WebSockets for bidirectional, low-latency interaction.
2. Authenticate in the handshake: read the token from `client.handshake.auth` (not the query string, which ends up in logs), verify it in `handleConnection` or a connection middleware, attach the principal to `client.data`, and `disconnect(true)` on failure. Guards on `@SubscribeMessage` handlers protect messages, not the connection itself.
3. Authorize per message for resource access (joining a room means checking that the principal may see that room's resource). Validate payloads with `ValidationPipe` on the gateway, and make sure errors come back as `WsException` through a filter rather than crashing the handler.
4. More than one instance requires the **Redis adapter** (`@socket.io/redis-adapter`, or the sharded adapter on Redis Cluster) so `server.to(room).emit` reaches sockets on every instance. Use sticky sessions at the load balancer when HTTP long-polling is enabled, or restrict transports to `websocket`.
5. Emit from services through a gateway or emitter service. Don't inject the gateway into many services. For cross-process emits, publish via the adapter or a `@socket.io/redis-emitter`.
6. Design for reconnects: clients miss events while disconnected. Make state recoverable (fetch the current state on reconnect, or use Socket.IO connection-state recovery), and never treat an emit as delivered.
7. Bound per-connection resources: limit message size (`maxHttpBufferSize`), rate-limit messages per socket, clean up listeners and room membership in `handleDisconnect`, and tune heartbeat (`pingInterval`/`pingTimeout`) against proxy idle timeouts.

**Microservices**
8. `@EventPattern` (fire-and-forget, at-least-once on brokers) for notifications; `@MessagePattern` (request-response) only when the caller truly needs an answer, and always with a timeout: `firstValueFrom(client.send(...).pipe(timeout(ms)))`. A request-response call without a timeout hangs a request forever when the consumer is down.
9. Consumers are idempotent: brokers redeliver. Key on a message ID and record processing, or use conditional writes (`nestjs-data`).
10. Retries and dead-lettering belong to the broker (RabbitMQ DLX with TTL retry queues, Kafka retry topics). Ack after successful processing (RabbitMQ `noAck: false` + manual `channel.ack`), nack/reject to the DLQ on permanent failure.
11. Version message contracts: additive changes only, validated payloads (pipes work on microservice handlers), and a schema per pattern. Producer and consumer deploy independently.
12. Redis transport is pub/sub: no persistence, no acks, and messages are lost when no subscriber is connected. Use it for best-effort events only. Use RabbitMQ, Kafka or NATS JetStream when delivery matters.
13. Kafka: one consumer group per service, partition by entity key for ordering, keep handlers faster than the session timeout or the consumer gets kicked and the partition rebalances.
14. Hybrid apps (`connectMicroservice` + HTTP): call `startAllMicroservices()` before `listen()`, and know that global pipes, guards and interceptors registered with `useGlobal*` don't apply to microservices unless `inheritAppConfig: true`.

## Production Practices

- Load balancers: WebSocket upgrade support, idle timeout above the ping interval, connection draining on deploy.
- Graceful shutdown: stop accepting connections, notify clients (they reconnect elsewhere), close adapters and transport clients in shutdown hooks (`nestjs-production`).
- Observe connected sockets per instance, message rates, emit latency, transport consumer lag (Kafka), queue depth and DLQ size (RabbitMQ), and request-response timeout rate.
- Propagate a correlation ID in message headers or payload metadata across services for tracing.

## Security

- Unauthenticated sockets get disconnected. CORS for Socket.IO is configured with an origin allowlist.
- Microservice transports trust whatever is on the network: keep them on private networks, use TLS and broker credentials, and never expose a TCP or Redis transport port publicly.
- Validate every inbound message, because a message from another service is still untrusted input.
- Rate-limit socket messages per connection and per principal.

## Performance

- Each socket costs memory (buffers, listeners, room sets). Load-test the target connection count per instance and watch heap and event-loop lag.
- Broadcast fan-out to large rooms is CPU on every instance. Batch or throttle high-frequency updates (send deltas at a fixed rate, not per change).
- Prefer binary or compact payloads for high-frequency streams. Avoid large JSON per message.

## Common Mistakes

- Single-instance gateway logic deployed behind a scaled service with no adapter.
- Token in the query string; auth checked only in a guard on messages, so an unauthenticated connection stays open.
- `client.send()` without `timeout`.
- Treating Redis transport events as durable.
- Not acking (RabbitMQ) or blocking past the session timeout (Kafka), causing redelivery loops.
- Global pipes not applied to microservice handlers in hybrid apps.

## Anti-patterns

- Synchronous request-response chains across many services in the request path (latency and failure multiply).
- Shared database between services as the integration mechanism.
- Using WebSockets for what is really a polled REST endpoint or SSE.

## Testing

- Gateway e2e with `socket.io-client`: rejected without a token, accepted with one, message validation errors, room authorization, events received.
- Two-instance test with the Redis adapter for broadcast across instances (Testcontainers Redis).
- Microservice handler unit tests via the handler method; integration tests with the real broker container for ack, retry and DLQ behavior and duplicate delivery.
- Timeout tests for request-response clients with the consumer down.

## Governance

Precedence: user request → security/data-integrity floor (Engineering Mentor Mandatory rules when installed, otherwise this plugin's Security sections) → the project's conventions → official Nest docs for the project's version (plus Socket.IO and broker docs beyond Nest) → Engineering Mentor standards → this skill.

If `engineering-mentor` is installed, run `/engineering-mentor:architecture-review` for service-split decisions, `/engineering-mentor:security-review` for socket and transport auth, and `/engineering-mentor:idempotency` for consumers. Otherwise use this skill's guidelines as the checklist; unauthenticated message handlers or non-idempotent consumers of financial events are CRITICAL or HIGH.

## Related Skills

- `nestjs-security`: token verification and authorization rules reused by gateways.
- `nestjs-redis-queues`: durable background jobs (BullMQ), Redis connection management and Cluster.
- `nestjs-production`: connection draining, scaling, observability.
- `nestjs-architecture`: module boundaries between services and gateways.
