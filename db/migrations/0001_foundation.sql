-- M0 뼈대. 업무 테이블 16개는 M1에서 추가한다.
CREATE EXTENSION IF NOT EXISTS btree_gist;

CREATE TABLE events (
  id         bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  topic      text NOT NULL,
  actor      text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE sessions (
  token_hash text PRIMARY KEY,
  scope      text NOT NULL CHECK (scope IN ('service', 'admin')),
  account_id text NOT NULL,
  expires_at timestamptz NOT NULL
);
