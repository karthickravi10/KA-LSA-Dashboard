#!/usr/bin/env bash
# Tests schema.sql against a local Postgres that has supabase_stub.sql applied.
# Usage: PGHOST=/tmp/pg PGPORT=54329 PGUSER=postgres PGDATABASE=t tests/sql/rls_test.sh
set -u
PASS=0; FAIL=0
q() { psql -X -q -t -A -v ON_ERROR_STOP=1 "$@" 2>&1; }
ok()   { PASS=$((PASS+1)); echo "  ok   $1"; }
bad()  { FAIL=$((FAIL+1)); echo "  FAIL $1  -> $2"; }
# run SQL as an authenticated user
as() { # as <uuid> <email> <sql>
  q -c "begin; set local role authenticated; set local request.jwt.claim.sub = '$1'; set local request.jwt.claims = '{\"sub\":\"$1\",\"email\":\"$2\"}'; $3; commit;"
}
as_anon() { q -c "begin; set local role anon; $1; commit;"; }
expect_ok()   { out=$(eval "$2"); [ $? -eq 0 ] && ok "$1" || bad "$1" "$out"; }
expect_fail() { out=$(eval "$2"); echo "$out" | grep -qiE "error|denied|violates|row-level|only admin" && ok "$1" || bad "$1" "expected failure, got: $out"; }
expect_eq()   { out=$(eval "$2" | tr -d '\n'); [ "$out" = "$3" ] && ok "$1" || bad "$1" "got '$out' want '$3'"; }

ADM=11111111-1111-1111-1111-111111111111; VWR=22222222-2222-2222-2222-222222222222; PND=33333333-3333-3333-3333-333333333333
q -c "truncate public.app_state, public.datasets, public.uploads, public.profiles cascade; delete from auth.users; insert into public.app_state(id) values(true);" >/dev/null
q -c "insert into auth.users(id,email) values ('$ADM','admin@x.org'),('$VWR','viewer@x.org'),('$PND','pending@x.org');" >/dev/null

echo "profiles & roles"
expect_eq "new users start as pending" "q -c \"select role from public.profiles where id='$PND'\"" "pending"
q -c "select public.grant_role('admin@x.org','admin'); select public.grant_role('VIEWER@x.org','viewer');" >/dev/null
expect_eq "grant_role sets admin (case-insensitive email)" "q -c \"select role from public.profiles where id='$VWR'\"" "viewer"
expect_fail "grant_role for unknown email errors" "q -c \"select public.grant_role('nobody@x.org','viewer')\""
expect_fail "viewer cannot call grant_role" "as $VWR viewer@x.org \"select public.grant_role('viewer@x.org','admin')\""
expect_fail "admin cannot call grant_role from the browser" "as $ADM admin@x.org \"select public.grant_role('pending@x.org','admin')\""
expect_fail "viewer cannot update own role" "as $VWR viewer@x.org \"update public.profiles set role='admin' where id='$VWR'\""
expect_eq   "viewer role unchanged after attempt" "q -c \"select role from public.profiles where id='$VWR'\"" "viewer"
expect_eq   "viewer sees only own profile" "as $VWR viewer@x.org \"select count(*) from public.profiles\"" "1"
expect_eq   "admin sees all profiles" "as $ADM admin@x.org \"select count(*) from public.profiles\"" "3"

echo "anonymous and pending users"
expect_fail "anon cannot read app_state" "as_anon \"select * from public.app_state\""
expect_fail "anon cannot read datasets" "as_anon \"select * from public.datasets\""
expect_eq   "pending sees no app_state row" "as $PND pending@x.org \"select count(*) from public.app_state\"" "0"
expect_eq   "pending sees no uploads" "as $PND pending@x.org \"select count(*) from public.uploads\"" "0"

echo "admin publishes dataset #1"
DS1="jsonb_build_object('records',jsonb_build_array(jsonb_build_object('id',1)),'targets',jsonb_build_array(jsonb_build_object('n',1)),'latest','2026-11-30')"
U1=$(as $ADM admin@x.org "insert into public.uploads(original_filename,status,latest_data_date,records_processed,rows_read) values ('day1.xlsx','processing','2026-11-30',1,1) returning id" | head -1)
[ -n "$U1" ] && ok "admin inserts upload row (got id)" || bad "admin inserts upload row" "$U1"
expect_eq "uploaded_by defaults to caller" "q -c \"select uploaded_by_email from public.uploads where id='$U1'\"" "admin@x.org"
expect_ok "admin saves dataset" "as $ADM admin@x.org \"insert into public.datasets(upload_id,data) values ('$U1',$DS1)\""
expect_eq "nothing live before publish" "q -c \"select coalesce(current_upload_id::text,'none') from public.app_state\"" "none"
expect_fail "viewer cannot publish" "as $VWR viewer@x.org \"select public.publish_upload('$U1')\""
expect_fail "anon cannot publish" "as_anon \"select public.publish_upload('$U1')\""
expect_ok "admin publishes" "as $ADM admin@x.org \"select public.publish_upload('$U1')\""
expect_eq "app_state points at upload" "q -c \"select (current_upload_id='$U1')::text||original_filename||version from public.app_state\"" "trueday1.xlsx1"
expect_eq "viewer reads live dataset" "as $VWR viewer@x.org \"select data->>'latest' from public.datasets\"" "2026-11-30"
expect_eq "viewer reads app_state" "as $VWR viewer@x.org \"select count(*) from public.app_state\"" "1"
expect_eq "pending cannot read live dataset" "as $PND pending@x.org \"select count(*) from public.datasets\"" "0"
expect_eq "viewer cannot see upload history" "as $VWR viewer@x.org \"select count(*) from public.uploads\"" "0"
expect_fail "viewer cannot insert upload" "as $VWR viewer@x.org \"insert into public.uploads(original_filename,status) values ('x.xlsx','processing')\""
expect_fail "viewer cannot insert dataset" "as $VWR viewer@x.org \"insert into public.datasets(upload_id,data) values ('$U1',jsonb_build_object())\""
expect_fail "viewer cannot update app_state" "as $VWR viewer@x.org \"update public.app_state set current_upload_id=null\""
expect_eq "viewer update of app_state changed nothing" "q -c \"select (current_upload_id='$U1')::text from public.app_state\"" "true"
expect_fail "admin cannot insert a 'published' upload directly" "as $ADM admin@x.org \"insert into public.uploads(original_filename,status) values ('evil.xlsx','published')\""
expect_fail "admin cannot update uploads directly" "as $ADM admin@x.org \"update public.uploads set status='published' where id='$U1'\""
expect_fail "admin cannot delete uploads directly" "as $ADM admin@x.org \"delete from public.uploads where id='$U1'\""
expect_fail "cannot publish twice" "as $ADM admin@x.org \"select public.publish_upload('$U1')\""

echo "failed uploads keep the previous dataset"
U2=$(as $ADM admin@x.org "insert into public.uploads(original_filename,status) values ('bad.xlsx','processing') returning id" | head -1)
expect_fail "publish without a saved dataset is rejected" "as $ADM admin@x.org \"select public.publish_upload('$U2')\""
expect_eq "previous dataset still live" "q -c \"select (current_upload_id='$U1')::text from public.app_state\"" "true"
as $ADM admin@x.org "insert into public.datasets(upload_id,data) values ('$U2',jsonb_build_object('records',jsonb_build_array(),'targets',jsonb_build_array(jsonb_build_object('n',1))))" >/dev/null
expect_fail "publish with zero records is rejected" "as $ADM admin@x.org \"select public.publish_upload('$U2')\""
expect_eq "previous dataset still live after empty-records attempt" "q -c \"select (current_upload_id='$U1')::text from public.app_state\"" "true"
expect_ok "mark_upload_failed" "as $ADM admin@x.org \"select public.mark_upload_failed('$U2','Master sheet missing')\""
expect_eq "failed status + message stored" "q -c \"select status||':'||error_message from public.uploads where id='$U2'\"" "failed:Master sheet missing"
expect_eq "failed dataset removed" "q -c \"select count(*) from public.datasets where upload_id='$U2'\"" "0"
expect_fail "viewer cannot mark failed" "as $VWR viewer@x.org \"select public.mark_upload_failed('$U1','x')\""
expect_eq "live upload untouched by mark_upload_failed" "q -c \"select status from public.uploads where id='$U1'\"" "published"

echo "second successful upload supersedes the first"
DS2="jsonb_build_object('records',jsonb_build_array(jsonb_build_object('id',1),jsonb_build_object('id',2)),'targets',jsonb_build_array(jsonb_build_object('n',1)),'latest','2026-12-01')"
U3=$(as $ADM admin@x.org "insert into public.uploads(original_filename,status,latest_data_date,records_processed) values ('day2.xlsx','processing','2026-12-01',2) returning id" | head -1)
as $ADM admin@x.org "insert into public.datasets(upload_id,data) values ('$U3',$DS2)" >/dev/null
expect_ok "publish #2" "as $ADM admin@x.org \"select public.publish_upload('$U3')\""
expect_eq "old upload superseded" "q -c \"select status from public.uploads where id='$U1'\"" "superseded"
expect_eq "version bumped" "q -c \"select version from public.app_state\"" "2"
expect_eq "viewer now sees new dataset only" "as $VWR viewer@x.org \"select data->>'latest' from public.datasets\"" "2026-12-01"
expect_eq "admin history lists all 3 uploads" "as $ADM admin@x.org \"select count(*) from public.uploads\"" "3"
expect_eq "exactly one published row" "q -c \"select count(*) from public.uploads where status='published'\"" "1"

echo "retention keeps the last 10 superseded datasets"
for i in $(seq 1 12); do
  U=$(as $ADM admin@x.org "insert into public.uploads(original_filename,status,uploaded_at) values ('r$i.xlsx','processing',now()) returning id" | head -1)
  as $ADM admin@x.org "insert into public.datasets(upload_id,data) values ('$U',$DS2)" >/dev/null
  as $ADM admin@x.org "select public.publish_upload('$U')" >/dev/null
done
expect_eq "datasets kept = 1 live + 10 superseded" "q -c \"select count(*) from public.datasets\"" "11"
expect_eq "upload history rows all kept" "q -c \"select count(*) from public.uploads\"" "15"

echo "abandoned uploads are cleaned up"
q -c "insert into public.uploads(id,original_filename,status,uploaded_at) values ('99999999-9999-9999-9999-999999999999','stale.xlsx','processing', now()-interval '2 hours')" >/dev/null
U=$(as $ADM admin@x.org "insert into public.uploads(original_filename,status) values ('z.xlsx','processing') returning id" | head -1)
as $ADM admin@x.org "insert into public.datasets(upload_id,data) values ('$U',$DS2)" >/dev/null
as $ADM admin@x.org "select public.publish_upload('$U')" >/dev/null
expect_eq "stale processing upload marked failed" "q -c \"select status from public.uploads where id='99999999-9999-9999-9999-999999999999'\"" "failed"

echo "storage bucket policies"
expect_eq "workbooks bucket is private" "q -c \"select public::text from storage.buckets where id='workbooks'\"" "false"
expect_ok   "admin may upload to workbooks" "as $ADM admin@x.org \"insert into storage.objects(bucket_id,name) values ('workbooks','a/b.xlsx')\""
expect_fail "viewer may not upload to workbooks" "as $VWR viewer@x.org \"insert into storage.objects(bucket_id,name) values ('workbooks','a/c.xlsx')\""
expect_eq "viewer cannot list workbooks" "as $VWR viewer@x.org \"select count(*) from storage.objects\"" "0"

echo; echo "RESULT: $PASS passed, $FAIL failed"; [ $FAIL -eq 0 ]
