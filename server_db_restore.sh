#!/bin/sh
echo $0
DIR=$(cd $(dirname $0); pwd)
echo $DIR
cd $DIR
DUMP_FILE="/var/chilocabinet.dump"
if [ ! -e $DUMP_FILE ]; then
    echo "${DUMP_FILE} が存在しないためDBのリストアは行いません。"
    exit 1
fi
# /bin/sh（dash など）でも読めるよう、source ではなく . を使う
. ./.env
RESULT=1
# /bin/sh（dash など）でも回るよう、{1..10} ではなく seq を使う
for i in $(seq 1 10);
do
    docker compose -f docker-compose.production-db.yml exec -T db pg_restore --clean --if-exists -h 127.0.0.1 -p 5432 -d $DB_NAME -U $DB_USER -v < "$DUMP_FILE"
    RESULT=$?
    if [ $RESULT -eq 0 ]; then
        break
    else
        echo "DBのリストアに失敗したためリトライしています。${i} 回目"
    fi
    sleep 1
done
if [ $RESULT -ne 0 ]; then
    echo "リトライの上限に達したためDBのリストアを中断します。"
    exit 1
fi
exit 0
