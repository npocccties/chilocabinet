#!/bin/sh
echo $0
DIR=$(cd $(dirname $0); pwd)
echo $DIR
cd $DIR
# /bin/sh（dash など）でも読めるよう、source ではなく . を使う
. ./.env
/bin/sh app_stop.sh
/bin/sh app_start.sh
