CREATE TABLE shipments (
  tenant_id       text NOT NULL,
  tracking_number text NOT NULL,
  -- Null only inside the transaction that registers the first event.
  status          text CHECK (status IN ('CREADA', 'EN_RUTA', 'ENTREGADA', 'DEVUELTA')),
  status_since    timestamptz,
  PRIMARY KEY (tenant_id, tracking_number)
);

CREATE TABLE shipment_events (
  tenant_id       text NOT NULL,
  event_id        uuid NOT NULL,
  tracking_number text NOT NULL,
  status          text NOT NULL CHECK (status IN ('CREADA', 'EN_RUTA', 'ENTREGADA', 'DEVUELTA')),
  occurred_at     timestamptz NOT NULL,
  note            text,
  -- Breaks ties between events with the same date, by arrival order.
  sequence        bigint GENERATED ALWAYS AS IDENTITY,
  received_at     timestamptz NOT NULL DEFAULT now(),
  -- Guarantees idempotency. It includes the tenant so that a client can
  -- neither block nor detect the eventIds of another one.
  PRIMARY KEY (tenant_id, event_id),
  FOREIGN KEY (tenant_id, tracking_number) REFERENCES shipments
);

CREATE INDEX shipment_events_history
  ON shipment_events (tenant_id, tracking_number, occurred_at, sequence);

CREATE TABLE webhooks (
  tenant_id  text PRIMARY KEY,
  url        text NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Outbox: written in the same transaction as the event.
CREATE TABLE notifications (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id       text NOT NULL,
  event_id        uuid NOT NULL,
  status          text NOT NULL DEFAULT 'PENDING'
                  CHECK (status IN ('PENDING', 'SENT', 'FAILED')),
  attempts        integer NOT NULL DEFAULT 0,
  -- Next delivery or, while leased to a worker, when that lease expires.
  next_attempt_at timestamptz DEFAULT now(),
  last_error      text,
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, event_id),
  FOREIGN KEY (tenant_id, event_id) REFERENCES shipment_events
);

CREATE INDEX notifications_due ON notifications (next_attempt_at) WHERE status = 'PENDING';
CREATE INDEX notifications_lookup ON notifications (tenant_id, status, created_at DESC);
