#!/bin/sh
echo $0
DIR=$(cd $(dirname $0); pwd)
echo $DIR
cd $DIR
# /bin/sh（dash など）でも読めるよう、source ではなく . を使う
. ./.env
BACKUP_FILE="${DIR}/postgresql/data/chilocabinet.dump"
# 失敗したダンプで前のバックアップを上書きしないよう、一時ファイルに取り、成功したときだけ置き換えて控えに回す
if docker compose -f docker-compose.production-db.yml exec -T db pg_dump -h 127.0.0.1 \
    -p 5432 -d $DB_NAME -U $DB_USER \
    -Fc -v  > "${BACKUP_FILE}.tmp"; then
    mv "${BACKUP_FILE}.tmp" "$BACKUP_FILE"
    echo "start to ./server_db_backup_dump.sh"
    sudo cp $BACKUP_FILE /var
    /bin/sh ./server_db_backup_dump.sh
else
    rm -f "${BACKUP_FILE}.tmp"
    echo "chilocabinet.dumpが出力できませんでした。"
    exit 1
fi
