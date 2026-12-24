-- 계좌가 바뀐 뒤 처음 확정되는 정산에 '계좌 변경됨'을 표시하기 위한 칸.
-- 바뀐 계좌가 사용 상태가 될 때 켜고, 첫 정산을 확정하면서 끈다.
ALTER TABLE payout_accounts ADD COLUMN warn_next_settlement boolean NOT NULL DEFAULT false;

ALTER TABLE idempotency_keys ADD CHECK (trim(key) <> '');
