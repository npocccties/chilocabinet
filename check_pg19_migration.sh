#!/bin/sh
# PostgreSQL 13 のデータ（db_data）があるのに 19 のデータ（db_data_pg19）がないときは、19 への移行がまだなので止める。
# 新しいコードのまま起動・再起動すると、空の 19 の DB で動き始めてしまう（doc/upgrade-postgresql-19.md の手順で移行する）。
# app_start.sh と app_stop.sh の最初に呼ぶ（止める前に気づけるように）。
DIR=$(cd $(dirname $0); pwd)
cd $DIR
# 確かめられないときは、素通りさせずに止める
fail_unchecked() {
    echo "ERROR: $1ため、19 への移行が済んでいるかを確かめられません。何も変えずに止めます。"
    exit 1
}
# DB の compose は -p を付けずに起動するので、compose が使うプロジェクト名（.env の COMPOSE_PROJECT_NAME も含めて解決したもの）を使う。
# （JSON の一番上の階層の "name" だけを拾う。ネットワークやボリュームの "name" は、より深く字下げされている）
# 取れないときに別の名前で探すと、13 のデータを見落として通ってしまうので止める
DB_PROJECT=$(docker compose -f docker-compose.production-db.yml config --format json 2>/dev/null | sed -n 's/^  "name": *"\([^"]*\)".*/\1/p' | head -1)
[ -n "$DB_PROJECT" ] || fail_unchecked "compose のプロジェクト名を取れない（docker compose -f docker-compose.production-db.yml config が失敗した）"
OLD=$(docker volume ls -q --filter "label=com.docker.compose.project=${DB_PROJECT}" --filter label=com.docker.compose.volume=db_data 2>/dev/null) || fail_unchecked "Docker からボリュームの一覧を取れない"
NEW=$(docker volume ls -q --filter "label=com.docker.compose.project=${DB_PROJECT}" --filter label=com.docker.compose.volume=db_data_pg19 2>/dev/null) || fail_unchecked "Docker からボリュームの一覧を取れない"
if [ -n "$OLD" ] && [ -z "$NEW" ]; then
    echo "ERROR: PostgreSQL 13 のデータがあり、19 への移行がまだです。何も変えずに止めます。"
    echo "       doc/upgrade-postgresql-19.md の手順で移行してください（移行前のコードに戻すときは、git checkout で戻してから実行）。"
    exit 1
fi
exit 0
