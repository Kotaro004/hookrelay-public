import { pgTable, uuid, text, timestamp, jsonb, integer, boolean, pgEnum, index, unique } from 'drizzle-orm/pg-core';
export const deliveryStatusEnum = pgEnum('delivery_status', ['pending', 'in_progress', 'success', 'failed', 'dlq']);
export const tenants = pgTable('tenants', {
  id: uuid('id').primaryKey().defaultRandom(), name: text('name').notNull(),
  apiKeyHash: text('api_key_hash').unique(), createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});
export const endpoints = pgTable('endpoints', {
  id: uuid('id').primaryKey().defaultRandom(),
  tenantId: uuid('tenant_id').references(() => tenants.id, { onDelete: 'cascade' }).notNull(),
  url: text('url').notNull(), description: text('description'), secret: text('secret').notNull(),
  previousSecret: text('previous_secret'), previousSecretExpiresAt: timestamp('previous_secret_expires_at', { withTimezone: true }),
  subscribedEvents: text('subscribed_events').array().default([]).notNull(), active: boolean('active').default(true).notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});
export const events = pgTable('events', {
  id: uuid('id').primaryKey().defaultRandom(),
  tenantId: uuid('tenant_id').references(() => tenants.id, { onDelete: 'cascade' }).notNull(),
  type: text('type').notNull(), payload: jsonb('payload').notNull(), payloadHash: text('payload_hash'),
  idempotencyKey: text('idempotency_key').notNull(), createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
}, (t) => ({
  uniqueIdempotency: unique().on(t.tenantId, t.idempotencyKey),
  typeIndex: index('events_tenant_type_idx').on(t.tenantId, t.type),
  createdIndex: index('events_tenant_created_idx').on(t.tenantId, t.createdAt),
}));
export const deliveries = pgTable('deliveries', {
  id: uuid('id').primaryKey().defaultRandom(),
  tenantId: uuid('tenant_id').references(() => tenants.id, { onDelete: 'cascade' }).notNull(),
  eventId: uuid('event_id').references(() => events.id, { onDelete: 'cascade' }).notNull(),
  endpointId: uuid('endpoint_id').references(() => endpoints.id, { onDelete: 'cascade' }).notNull(),
  status: deliveryStatusEnum('status').default('pending').notNull(), attempts: integer('attempts').default(0).notNull(),
  maxAttempts: integer('max_attempts').default(5).notNull(), nextRetryAt: timestamp('next_retry_at', { withTimezone: true }),
  lastStatusCode: integer('last_status_code'), lastError: text('last_error'),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
}, (t) => ({
  uniqueEventEndpoint: unique().on(t.eventId, t.endpointId),
  statusIndex: index('deliveries_tenant_status_idx').on(t.tenantId, t.status),
  createdIndex: index('deliveries_tenant_created_idx').on(t.tenantId, t.createdAt),
}));
export const deliveryAttempts = pgTable('delivery_attempts', {
  id: uuid('id').primaryKey().defaultRandom(),
  deliveryId: uuid('delivery_id').references(() => deliveries.id, { onDelete: 'cascade' }).notNull(),
  attemptNumber: integer('attempt_number').notNull(), statusCode: integer('status_code'),
  responseBody: text('response_body'), error: text('error'), durationMs: integer('duration_ms'),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
}, (t) => ({
  createdIndex: index('delivery_attempts_created_idx').on(t.createdAt),
}));
