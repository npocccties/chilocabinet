#!/bin/sh
echo $0
DIR=$(cd $(dirname $0); pwd)
echo $DIR
cd $DIR
# 19 への移行の前に新しいコードで止めると、そのあとの起動が止まる。止める前に気づけるよう、先に確かめる
/bin/sh ./check_pg19_migration.sh || exit 1
# バックアップに失敗しても止める（DB のデータはボリュームに残る）。失敗したことは分かるように出す
/bin/sh ./server_db_backup.sh || echo "WARN: DB のバックアップに失敗しました。前回のバックアップのまま止めます。"
docker compose -f docker-compose.production-db.yml down
docker compose -f docker-compose.production.yml -p chilocabinet down -v
