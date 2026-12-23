-- 업무 테이블 16개. 설계안 2-2. 시각은 DB가 정하지 않고 서버의 시계(src/server/clock.ts)로 넣는다.
DROP TABLE events, sessions;

-- 계정 -------------------------------------------------------------------
CREATE TABLE organizations (
  id                 text PRIMARY KEY,
  kind               text NOT NULL CHECK (kind IN ('SHIPPER', 'CARRIER')),
  name               text NOT NULL,
  payment_terms_days int CHECK (payment_terms_days >= 0), -- 정산 확정 후 며칠 안에 지급하는지
  CHECK ((kind = 'SHIPPER') = (payment_terms_days IS NOT NULL))
);

CREATE TABLE users (
  id       text PRIMARY KEY,
  name     text NOT NULL,
  role     text NOT NULL CHECK (role IN ('shipper', 'driver', 'admin')),
  org_id   text REFERENCES organizations,
  approval text NOT NULL CHECK (approval IN ('PENDING', 'APPROVED', 'REJECTED')),
  CHECK (CASE role WHEN 'shipper' THEN org_id IS NOT NULL WHEN 'admin' THEN org_id IS NULL ELSE true END)
);

CREATE TABLE sessions (
  token_hash text PRIMARY KEY,
  scope      text NOT NULL CHECK (scope IN ('service', 'admin')),
  user_id    text NOT NULL REFERENCES users,
  expires_at timestamptz NOT NULL
);

-- 기준 정보 ----------------------------------------------------------------
CREATE TABLE vehicles (
  id          text PRIMARY KEY,
  driver_id   text NOT NULL UNIQUE REFERENCES users, -- 기사 1명당 1대
  tonnage     int NOT NULL CHECK (tonnage IN (15, 25)),
  waste_types text[] NOT NULL CHECK (cardinality(waste_types) > 0 AND waste_types <@ ARRAY['CONCRETE', 'ASPHALT', 'WOOD', 'MIXED']),
  zones       int[] NOT NULL CHECK (cardinality(zones) > 0 AND zones <@ ARRAY[1, 2, 3, 4]),
  on_break    boolean NOT NULL DEFAULT false
);

CREATE TABLE sites (
  id     text PRIMARY KEY,
  kind   text NOT NULL CHECK (kind IN ('LOADING', 'UNLOADING')),
  name   text NOT NULL,
  org_id text REFERENCES organizations, -- 상차 현장의 배출자
  zone   int NOT NULL CHECK (zone BETWEEN 1 AND 4),
  x      int NOT NULL, -- 가상 좌표(m)
  y      int NOT NULL,
  CHECK ((kind = 'LOADING') = (org_id IS NOT NULL))
);

-- 배차 -------------------------------------------------------------------
CREATE TABLE orders (
  id                int GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  shipper_org_id    text NOT NULL REFERENCES organizations,
  loading_site_id   text NOT NULL REFERENCES sites,
  unloading_site_id text NOT NULL REFERENCES sites,
  waste_type        text NOT NULL CHECK (waste_type IN ('CONCRETE', 'ASPHALT', 'WOOD', 'MIXED')),
  tonnage           int NOT NULL CHECK (tonnage IN (15, 25)),
  slot              int NOT NULL CHECK (slot BETWEEN 1 AND 4),
  starts_at         timestamptz NOT NULL,
  ends_at           timestamptz NOT NULL,
  fare              bigint NOT NULL CHECK (fare > 0), -- 회차당 운송료(원)
  required_count    int NOT NULL CHECK (required_count > 0),
  remaining_count   int NOT NULL,
  source            text NOT NULL CHECK (source IN ('DIRECT', 'PHONE')),
  status            text NOT NULL CHECK (status IN ('OPEN', 'CLOSED', 'DONE', 'CANCELLED')),
  close_reason      text CHECK (close_reason IN ('FULL', 'MANUAL', 'EXPIRED')),
  created_by        text NOT NULL REFERENCES users,
  created_at        timestamptz NOT NULL,
  CONSTRAINT orders_capacity CHECK (remaining_count BETWEEN 0 AND required_count),
  CHECK (starts_at < ends_at),
  CHECK (CASE status WHEN 'OPEN' THEN close_reason IS NULL WHEN 'CLOSED' THEN close_reason IS NOT NULL ELSE true END)
);

CREATE TABLE offers (
  id             int GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  order_id       int NOT NULL REFERENCES orders,
  driver_id      text NOT NULL REFERENCES users,
  round          int NOT NULL CHECK (round > 0), -- 발송 차수
  status         text NOT NULL CHECK (status IN ('PENDING', 'ACCEPTED', 'DECLINED', 'CLOSED')),
  decline_reason text CHECK (decline_reason IS NULL OR status = 'DECLINED'),
  created_at     timestamptz NOT NULL,
  UNIQUE (order_id, driver_id, round)
);
CREATE UNIQUE INDEX offers_one_pending ON offers (order_id, driver_id) WHERE status = 'PENDING';
CREATE INDEX offers_driver ON offers (driver_id, status);

CREATE TABLE dispatches (
  id           int GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  order_id     int NOT NULL REFERENCES orders,
  offer_id     int NOT NULL UNIQUE REFERENCES offers,
  driver_id    text NOT NULL REFERENCES users,
  vehicle_id   text NOT NULL REFERENCES vehicles,
  during       tstzrange NOT NULL,
  -- 확정 당시 조건. 나중에 소속이나 차량 정보가 바뀌어도 그대로 둔다.
  fare         bigint NOT NULL CHECK (fare > 0),
  tonnage      int NOT NULL,
  waste_type   text NOT NULL,
  payee_org_id text REFERENCES organizations, -- 비어 있으면 기사 본인이 받는다
  status       text NOT NULL CHECK (status IN
                 ('CONFIRMED', 'IN_PROGRESS', 'REPORTED', 'NEEDS_REVIEW', 'REWORK', 'VERIFIED', 'SETTLED', 'CANCELLED')),
  replaces_id  int UNIQUE REFERENCES dispatches, -- 대신한 배차
  created_at   timestamptz NOT NULL,
  CONSTRAINT dispatches_no_overlap EXCLUDE USING gist (vehicle_id WITH =, during WITH &&)
    WHERE (status IN ('CONFIRMED', 'IN_PROGRESS'))
);
CREATE INDEX dispatches_order ON dispatches (order_id);
CREATE INDEX dispatches_driver ON dispatches (driver_id);

CREATE TABLE completion_reports (
  id          int GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  dispatch_id int NOT NULL REFERENCES dispatches,
  round       int NOT NULL CHECK (round > 0), -- 보고 차수
  location    text NOT NULL CHECK (location IN ('ARRIVED', 'AWAY', 'FAILED')),
  x           int,
  y           int,
  distance_m  int CHECK (distance_m >= 0),
  evidence    text[] NOT NULL CHECK (evidence <@ ARRAY['PHOTO', 'TICKET']),
  verdict     text NOT NULL CHECK (verdict IN ('NORMAL', 'NEEDS_REVIEW')),
  created_at  timestamptz NOT NULL,
  UNIQUE (dispatch_id, round),
  CHECK (num_nulls(x, y, distance_m) = CASE location WHEN 'FAILED' THEN 3 ELSE 0 END)
);

-- 정산 -------------------------------------------------------------------
CREATE TABLE payout_accounts (
  id            int GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  payee_user_id text REFERENCES users,
  payee_org_id  text REFERENCES organizations,
  label         text NOT NULL, -- 가상 계좌
  status        text NOT NULL CHECK (status IN ('ACTIVE', 'REVIEW', 'OLD', 'REJECTED')),
  CHECK (num_nonnulls(payee_user_id, payee_org_id) = 1)
);
CREATE UNIQUE INDEX payout_accounts_one_active ON payout_accounts (payee_user_id, payee_org_id) NULLS NOT DISTINCT WHERE status = 'ACTIVE';
CREATE UNIQUE INDEX payout_accounts_one_review ON payout_accounts (payee_user_id, payee_org_id) NULLS NOT DISTINCT WHERE status = 'REVIEW';

CREATE TABLE settlements (
  id              int GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  dispatch_id     int NOT NULL CONSTRAINT settlements_one_per_dispatch UNIQUE REFERENCES dispatches,
  payer_org_id    text NOT NULL REFERENCES organizations,
  payee_user_id   text REFERENCES users,
  payee_org_id    text REFERENCES organizations,
  due_on          date NOT NULL,
  status          text NOT NULL CHECK (status IN ('UNPAID', 'PARTIAL', 'AWAITING_RECEIPT', 'COMPLETED')),
  account_changed boolean NOT NULL DEFAULT false,
  -- 처리 중인 이의. 처리하면 비우고 이력은 events에 남긴다.
  disputed_at     timestamptz,
  disputed_by     text REFERENCES users,
  dispute_reason  text,
  created_at      timestamptz NOT NULL,
  CHECK (num_nonnulls(payee_user_id, payee_org_id) = 1),
  CHECK (num_nonnulls(disputed_at, disputed_by, dispute_reason) IN (0, 3)),
  CHECK (status <> 'COMPLETED' OR disputed_at IS NULL)
);

CREATE TABLE ledger_entries (
  id            int GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  settlement_id int NOT NULL REFERENCES settlements,
  kind          text NOT NULL CHECK (kind IN ('FARE', 'ADJUSTMENT')),
  amount        bigint NOT NULL,
  reason        text,
  created_by    text NOT NULL REFERENCES users,
  created_at    timestamptz NOT NULL,
  CHECK (CASE kind WHEN 'FARE' THEN amount > 0 ELSE amount <> 0 AND reason IS NOT NULL END)
);
CREATE UNIQUE INDEX ledger_one_fare ON ledger_entries (settlement_id) WHERE kind = 'FARE';

CREATE FUNCTION deny_ledger_change() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION '정산 원장은 고치거나 지울 수 없습니다.' USING ERRCODE = 'restrict_violation';
END $$;
CREATE TRIGGER ledger_append_only BEFORE UPDATE OR DELETE ON ledger_entries
  FOR EACH ROW EXECUTE FUNCTION deny_ledger_change();
CREATE TRIGGER ledger_no_truncate BEFORE TRUNCATE ON ledger_entries
  FOR EACH STATEMENT EXECUTE FUNCTION deny_ledger_change();

CREATE TABLE payments (
  id            int GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  settlement_id int NOT NULL REFERENCES settlements,
  account_id    int NOT NULL REFERENCES payout_accounts, -- 지급 당시 계좌
  amount        bigint NOT NULL CHECK (amount > 0),
  paid_on       date NOT NULL,
  created_by    text NOT NULL REFERENCES users,
  created_at    timestamptz NOT NULL,
  voided_at     timestamptz,
  void_reason   text,
  CHECK ((voided_at IS NULL) = (void_reason IS NULL))
);
CREATE INDEX payments_settlement ON payments (settlement_id);

-- 기록 -------------------------------------------------------------------
CREATE TABLE events (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  entity      text NOT NULL,
  entity_id   text NOT NULL,
  order_id    int REFERENCES orders, -- 관련 주문. 볼 수 있는 사람을 정할 때 쓴다
  action      text NOT NULL,
  from_status text,
  to_status   text,
  actor_role  text NOT NULL CHECK (actor_role IN ('shipper', 'driver', 'admin', 'system')),
  actor_id    text REFERENCES users,
  reason      text,
  created_at  timestamptz NOT NULL,
  topic       text NOT NULL GENERATED ALWAYS AS (entity || ':' || entity_id) STORED, -- 화면에 보내는 유일한 내용
  CHECK ((actor_role = 'system') = (actor_id IS NULL))
);
CREATE INDEX events_order ON events (order_id);

CREATE TABLE notifications (
  id         int GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id    text NOT NULL REFERENCES users,
  order_id   int REFERENCES orders,
  message    text NOT NULL,
  created_at timestamptz NOT NULL,
  read_at    timestamptz
);
CREATE INDEX notifications_user ON notifications (user_id, id);

CREATE TABLE idempotency_keys (
  user_id    text NOT NULL REFERENCES users,
  key        text NOT NULL,
  request    text NOT NULL, -- 같은 번호로 다른 요청을 보냈는지 확인한다
  response   jsonb,
  created_at timestamptz NOT NULL,
  PRIMARY KEY (user_id, key)
);
