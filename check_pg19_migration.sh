#!/bin/sh
# PostgreSQL 13 のデータ（db_data）があるのに 19 のデータ（db_data_pg19）がないときは、19 への移行がまだなので止める。
# 新しいコードのまま起動・再起動すると、空の 19 の DB で動き始めてしまう（doc/upgrade-postgresql-19.md の手順で移行する）。
# app_start.sh と app_stop.sh の最初に呼ぶ（止める前に気づけるように）。
DIR=$(cd $(dirname $0); pwd)
cd $DIR
# DB の compose は -p を付けずに起動するので、compose が使うプロジェクト名（.env の COMPOSE_PROJECT_NAME も含めて解決したもの）を使う。
# 取れないときは、compose の既定（ディレクトリ名を小文字にしたもの）にする
# （JSON の一番上の階層の "name" だけを拾う。ネットワークやボリュームの "name" は、より深く字下げされている）
DB_PROJECT=$(docker compose -f docker-compose.production-db.yml config --format json 2>/dev/null | sed -n 's/^  "name": *"\([^"]*\)".*/\1/p' | head -1)
if [ -z "$DB_PROJECT" ]; then
    DB_PROJECT=$(basename "$DIR" | tr 'A-Z' 'a-z' | sed 's/[^a-z0-9_-]//g')
fi
# Docker に問い合わせられないときは、確かめられないので止める（素通りさせない）
if ! docker volume ls -q >/dev/null 2>&1; then
    echo "ERROR: Docker からボリュームの一覧を取れないため、19 への移行が済んでいるかを確かめられません。何も変えずに止めます。"
    exit 1
fi
OLD=$(docker volume ls -q --filter "label=com.docker.compose.project=${DB_PROJECT}" --filter label=com.docker.compose.volume=db_data)
NEW=$(docker volume ls -q --filter "label=com.docker.compose.project=${DB_PROJECT}" --filter label=com.docker.compose.volume=db_data_pg19)
if [ -n "$OLD" ] && [ -z "$NEW" ]; then
    echo "ERROR: PostgreSQL 13 のデータがあり、19 への移行がまだです。何も変えずに止めます。"
    echo "       doc/upgrade-postgresql-19.md の手順で移行してください（移行前のコードに戻すときは、git checkout で戻してから実行）。"
    exit 1
fi
exit 0
