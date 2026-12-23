-- 데이터를 초기화하면 변경 번호가 1부터 다시 시작한다. 화면이 이전 데이터의 번호를 들고 있는지
-- 알아볼 수 있도록 DB를 새로 만들 때마다 다른 값을 둔다.
CREATE TABLE db_instance (id text PRIMARY KEY);
INSERT INTO db_instance VALUES (left(replace(gen_random_uuid()::text, '-', ''), 8));
