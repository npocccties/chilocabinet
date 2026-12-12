#!/bin/sh
# バックエンドのコンテナ起動
echo $0
DIR=$(cd $(dirname $0); pwd)
echo $DIR
cd $DIR
if ! docker network ls | grep db_network > /dev/null 2>&1; then
    docker network create db_network
fi

# PostgreSQL 13 のデータ（db_data）があるのに 19 のデータ（db_data_pg19）がないときは、移行の前なので起動しない。
# そのまま起動すると、空の 19 の DB で動き始めてしまう（doc/upgrade-postgresql-19.md の手順で移行する）。
# DB の compose は -p を付けずに起動しているので、プロジェクト名はディレクトリ名（小文字）になる
DB_PROJECT=${COMPOSE_PROJECT_NAME:-$(basename "$DIR" | tr 'A-Z' 'a-z' | sed 's/[^a-z0-9_-]//g')}
if [ -n "$(docker volume ls -q --filter "label=com.docker.compose.project=${DB_PROJECT}" --filter label=com.docker.compose.volume=db_data)" ] && \
   [ -z "$(docker volume ls -q --filter "label=com.docker.compose.project=${DB_PROJECT}" --filter label=com.docker.compose.volume=db_data_pg19)" ]; then
    echo "ERROR: PostgreSQL 13 のデータがあり、19 への移行がまだです。doc/upgrade-postgresql-19.md の手順で移行してください。"
    exit 1
fi

# ベースイメージのパッチ版の修正を毎回取り込むため、起動の前に pull する
# 取れなかったとき（ネットワークの不調など）は、手元にあるイメージのまま続ける
docker compose -f docker-compose.production-db.yml pull -q || echo "WARN: PostgreSQL のイメージを pull できませんでした。手元のイメージで続けます。"
docker compose -f docker-compose.production.yml -p chilocabinet pull -q --ignore-buildable || echo "WARN: nginx のイメージを pull できませんでした。手元のイメージで続けます。"
docker pull -q node:26-alpine || echo "WARN: Node のイメージを pull できませんでした。手元のイメージで続けます。"

docker compose -f docker-compose.production-db.yml up -d

if docker ps -q --filter "name=^chilocabinet$" | grep -q .; then
    echo "Stopping existing container: chilocabinet"
    docker container stop chilocabinet
fi

docker compose -f docker-compose.production.yml -p chilocabinet up -d --build
# 使ったイメージの版（ダイジェスト）を記録する
echo "$(date '+%Y-%m-%d %H:%M:%S') $(docker image inspect --format '{{index .RepoDigests 0}}' node:26-alpine nginx:1.30 postgres:19 | tr '\n' ' ')" >> image-versions.log || true
