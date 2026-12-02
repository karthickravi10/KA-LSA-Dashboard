#!/usr/bin/env bash
# Recreates the throwaway test database: Supabase stand-ins + supabase/schema.sql
set -e
P="psql -h ${PGHOST:-/tmp/pg} -p ${PGPORT:-54329} -U ${PGUSER:-postgres} -v ON_ERROR_STOP=1 -q"
cd "$(dirname "$0")/../.."
$P -d postgres -c "drop database if exists t" -c "create database t"
$P -d t -f tests/sql/supabase_stub.sql 2>&1 | grep -v "wal_level\|HINT" || true
$P -d t -f supabase/schema.sql 2>&1 | grep -v NOTICE || true
echo "test database ready"
