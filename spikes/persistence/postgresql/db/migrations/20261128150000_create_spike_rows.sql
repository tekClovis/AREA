-- migrate:up
CREATE TABLE spike_rows (
    id         BIGSERIAL PRIMARY KEY,
    label      TEXT        NOT NULL,
    payload    JSONB       NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- migrate:down
DROP TABLE spike_rows;
