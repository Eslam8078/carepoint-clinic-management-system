# Carepoint Architecture

Carepoint is a modular monolith. The API is organized by business capability so that each module owns its routes, persistence models, validation, and application services. This keeps deployment simple while preserving boundaries that can be extracted later if operational scale justifies it.

## Runtime components

- `client`: React + TypeScript single-page application.
- `server`: Express + TypeScript API.
- `MongoDB`: application persistence. A replica set is required for transactional workflows.
- `Paymob`: hosted checkout integration. Card data is handled by the payment provider, not by Carepoint.

## Server boundaries

- `config`: environment validation, database connection, and indexes.
- `middleware`: authentication, request context, and cross-cutting HTTP concerns.
- `modules`: domain capabilities such as appointments, clinical records, billing, payments, doctors, and notifications.
- `integrations`: provider-specific adapters. Payment-provider details should remain behind the payment module boundary.
- `jobs`: scheduled work such as reminders and expiry handling when a queue/worker is introduced.

## Payment boundary

The billing module owns invoice balances. The payments module owns payment attempts and provider callbacks. A provider adapter creates hosted checkout sessions and verifies provider signatures. The browser redirect is informational only; only a verified server callback can confirm a payment. Invoice balance changes and payment-attempt state changes are committed in a MongoDB transaction.

## Extension rules

1. Keep controllers thin: parse input, call a service, return a response.
2. Put business rules in services, not React components or route handlers.
3. Validate external input at the boundary.
4. Do not trust IDs, prices, roles, payment states, or tenant identifiers supplied by the browser.
5. Keep provider-specific request/response formats inside their adapter.
6. Add tests for authorization, state transitions, duplicate requests, and failure paths whenever a module changes.

## Tenant model status

The current release is single-clinic. `clinicId` appearing on an individual model is not sufficient tenant isolation. A future SaaS release must introduce clinic membership and tenant context at authentication, enforce it in every query and mutation, use compound tenant-aware indexes, and prove isolation with negative cross-tenant tests before enabling multiple clinics.
