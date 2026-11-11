# ADR 003: Real-Time Messaging via Server-Sent Events (SSE)

- **Date:** 2026-11-12
- **Status:** Accepted (Implemented in Phase 8)

## Context
SecureMarket needs near-real-time buyer–seller messaging without third-party SaaS brokers.

## Decision
Use **Server-Sent Events (SSE)** (`text/event-stream`) served from a standard Next.js App Router route handler for server-to-client message push, paired with standard `POST` route handlers for sending messages and marking them read.

## Rationale
- Fits Next.js App Router and Payload 3.x without wrapping Next.js in a custom Node HTTP server (which Socket.IO requires).
- Reuses the exact same origin and `HttpOnly` session cookie authentication as every other route handler.
- Messaging traffic is naturally one-way push (new message events to participants) plus request/response sends.

## Swap-In Alternative
If bidirectional WebSocket transport (e.g., Socket.IO) is ever required, the service layer (`conversations`/`messages` services) remains unchanged and only the push transport adapter in Phase 8 is replaced with a custom server + Socket.IO cookie handshake.
