#!/bin/sh
# バックエンドのコンテナ起動
echo $0
DIR=$(cd $(dirname $0); pwd)
echo $DIR
cd $DIR
if ! docker network ls | grep db_network > /dev/null 2>&1; then
    docker network create db_network
fi

# ベースイメージのパッチ版の修正を毎回取り込むため、起動の前に pull する
docker compose -f docker-compose.production-db.yml pull -q
docker compose -f docker-compose.production.yml -p chilocabinet pull -q --ignore-buildable
docker pull -q node:26-alpine

docker compose -f docker-compose.production-db.yml up -d

if docker ps -q --filter "name=^chilocabinet$" | grep -q .; then
    echo "Stopping existing container: chilocabinet"
    docker container stop chilocabinet
fi

docker compose -f docker-compose.production.yml -p chilocabinet up -d --build
# 使ったイメージの版（ダイジェスト）を記録する
echo "$(date '+%Y-%m-%d %H:%M:%S') $(docker image inspect --format '{{index .RepoDigests 0}}' node:26-alpine nginx:1.30 postgres:19 | tr '\n' ' ')" >> image-versions.log
