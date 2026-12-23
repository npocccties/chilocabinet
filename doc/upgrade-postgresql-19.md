# PostgreSQL 13 → 19 の移行手順

> この手順は、**v1.2 のコード**（`release/v1.2` ブランチ）で使うものです。コードを更新するときも、このブランチを使ってください。テナントに対応した版は、前の版のデータを引き継がずに空から始めるので、この移行は要りません（[switch-to-tenants.md](switch-to-tenants.md)）。

基盤の更新（Next.js 16・Node 26・PostgreSQL 19・nginx 1.30）で、DB を PostgreSQL 13 から 19 に上げます。
PostgreSQL はメジャー版が変わるとデータファイルに互換性がないので、ダンプを取って新しいボリュームに流し込みます。

- 13 のデータ（本番は `db_data` ボリューム、開発環境は `postgresql/data`）は消さずに残し、切り戻しに使います。
- 19 のデータは、本番は `db_data_pg19` ボリューム、開発環境は `postgresql/pg19` に置きます。
- 本番の前に、検証環境で同じ手順を通してください。
- この更新では `app_restart.sh` を使わず、この手順で進めてください。13 のデータがあって 19 のデータがない間は、新しいコードの `app_start.sh`・`app_stop.sh` は何もせずに止まります（空の 19 の DB で動き始めないようにするため。`check_pg19_migration.sh`）。手順 3 で 19 の DB を作ると、使えるようになります。
- nginx も 1.30 に上がります。`ssl on;` は廃止されたので、`nginx.conf` は `listen 443 ssl;` に書き換えてあります。サーバー上で `nginx.conf` を書き換えて使っている場合は、手順 2 でそちらも直します。

## 1. 事前の準備

1. 利用者に停止の時間を告知する（目安 30 分）。停止中は、ウォレットからのバッジの提出もできない。
1. サーバーで、リポジトリのファイルを手で書き換えていないかを確かめる。`M` の行があれば、その書き換え（サーバーごとの設定など）は手順 2 のコードの更新で引き継ぐ。
   ```
   git status --short
   git diff
   ```
1. 念のため、移行前のコードで DB のバックアップを取っておく（予行用の控え。移行には使わない）。
   ```
   ./server_db_backup.sh
   ```

## 2. 停止・移行用のダンプ・コードの更新

移行に使うダンプは、キャビネットを止めて書き込みがなくなってから取ります。止める前に取ると、その間に提出されたバッジが 19 に入りません。

1. キャビネットのアプリだけを止める（DB は動かしたままにする）。これで提出を含む書き込みが止まる。
   ```
   docker compose -f docker-compose.production.yml -p chilocabinet down
   ```
1. 件数と、2 つの表の内容（行のすべての列）のチェックサムを控えておく（手順 3 で比べる）。
   ```
   docker compose -f docker-compose.production-db.yml exec -T db sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -c "select (select count(*) from users) users, (select count(*) from submitted_badges) submitted_badges, (select md5(string_agg(md5(u::text), NULL order by u.user_id collate \"C\")) from users u) users_checksum, (select md5(string_agg(md5(b::text), NULL order by b.user_id collate \"C\", b.submitted_at, b.badge_class_id collate \"C\")) from submitted_badges b) badges_checksum;"'
   ```
1. 移行に使うダンプを取る。終了コードを見て、最後に `dump OK` と出ることを確かめる（出なければ先に進まない）。
   ```
   # ダンプには利用者のメールアドレスなどが入るので、ほかの人が読めない権限で作る（umask は ( ) の中だけ）
   ( umask 077; docker compose -f docker-compose.production-db.yml exec -T db sh -c 'pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Fc' > ~/chilocabinet-pg13.dump && echo "dump OK" )
   ```
1. ダンプが今取ったもので、読めることを確かめる。時刻が今で、大きさが 0 でないこと、表の一覧（`users`・`submitted_badges`）が出ることを見る。
   ```
   ls -l --time-style=full-iso ~/chilocabinet-pg13.dump
   docker compose -f docker-compose.production-db.yml exec -T db pg_restore -l < ~/chilocabinet-pg13.dump | grep "TABLE DATA"
   ```
1. ダンプを移行用の場所に置く。
   ```
   sudo mv ~/chilocabinet-pg13.dump /var/chilocabinet-pg13.dump
   sudo chmod 600 /var/chilocabinet-pg13.dump
   ```
1. DB を止める（`app_stop.sh` もバックアップを取ってから止めるが、移行には上で取ったダンプを使う）。
   ```
   ./app_stop.sh
   ```
1. コードを更新する（リリースのブランチ、またはタグを取り出す）。手順 1 で手での書き換えがあったときは、いったん退避してから更新し、戻す。戻したら、書き換えだけが差分に出ることを確かめる（「CONFLICT」と出たら止めて、書き換えを手で入れ直す。退避した内容は `git stash list` に残る）。
   ```
   git stash push -m "サーバーの書き換え"   # 手での書き換えがあるときだけ
   git pull                                 # ブランチを切り替えるときは git fetch のあと git checkout <ブランチ>
   git stash pop                            # 手での書き換えがあるときだけ
   git diff
   ```
1. `nginx.conf` に `ssl on;` が残っていないかを確かめる。残っていれば行を消し、`listen 443;` を `listen 443 ssl;` にする。直したら、nginx 1.30 で設定が通るかを確かめる。
   ```
   grep -n "ssl on\|listen 443" nginx.conf
   # .env の SSL_CERTS_DIR（証明書の場所）を、この確認の間だけ読み込む（( ) の外のシェルには残さない）
   ( set -a; . ./.env; set +a; docker run --rm --add-host chilocabinet:127.0.0.1 -v "$PWD/nginx.conf:/etc/nginx/conf.d/default.conf:ro" -v "${SSL_CERTS_DIR:?}/signed.crt:/etc/nginx/conf.d/signed.crt:ro" -v "${SSL_CERTS_DIR:?}/domain.key:/etc/nginx/conf.d/domain.key:ro" nginx:1.30 nginx -t )
   ```
   `SSL_CERTS_DIR` は `.env` に書いてある証明書の場所。`--add-host` は、設定の中の転送先（`chilocabinet`）を、確認のときだけ仮に解決するためのもの（ないと、設定が正しくても `host not found` で失敗する）。Basic 認証のファイルを別に置いている場合は、それも `-v` で同じ場所に渡す。

## 3. PostgreSQL 19 にデータを流し込む

DB だけを先に起動してから流し込みます。

1. DB だけを起動する。新しいボリュームなので、`sql/create_table.sql` で空の表ができる。前に移行して切り戻したことがあるときは、手順 5 の最後のとおり 19 のボリュームを消してあることを確かめてから起動する（`docker volume ls | grep db_data_pg19` で何も出ない）。
   ```
   docker network create db_network 2>/dev/null || true
   docker compose -f docker-compose.production-db.yml pull
   docker compose -f docker-compose.production-db.yml up -d
   docker compose -f docker-compose.production-db.yml exec -T db timeout 120 sh -c 'until pg_isready -h 127.0.0.1 -U "$POSTGRES_USER" -d "$POSTGRES_DB"; do sleep 1; done; postgres --version'
   ```
   `postgres (PostgreSQL) 19.x` と出ることを確認する。`-h 127.0.0.1` は省かない（初回の起動では、表を作る間だけ一時的なサーバーがソケットで応答するので、付けないと準備ができる前に次へ進んでしまう）。
1. ダンプを流し込む。空の表は `--clean` で消してから、ダンプの内容で作り直す。
   ```
   docker compose -f docker-compose.production-db.yml exec -T db sh -c 'pg_restore -U "$POSTGRES_USER" -d "$POSTGRES_DB" --clean --if-exists --exit-on-error' < /var/chilocabinet-pg13.dump
   ```
1. 件数とチェックサムを確認する。手順 2 で控えたものと同じであればよい。違ったら先に進まず、手順 3 の 2 からやり直す（`--clean` で入れ直せる）か、手順 5 で切り戻す。
   ```
   docker compose -f docker-compose.production-db.yml exec -T db sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -c "select (select count(*) from users) users, (select count(*) from submitted_badges) submitted_badges, (select md5(string_agg(md5(u::text), NULL order by u.user_id collate \"C\")) from users u) users_checksum, (select md5(string_agg(md5(b::text), NULL order by b.user_id collate \"C\", b.submitted_at, b.badge_class_id collate \"C\")) from submitted_badges b) badges_checksum;"'
   ```

1. 統計情報を作り直す（版をまたぐダンプでは引き継がれないため）。
   ```
   docker compose -f docker-compose.production-db.yml exec -T db sh -c 'vacuumdb -U "$POSTGRES_USER" -d "$POSTGRES_DB" --analyze-in-stages'
   ```

## 4. 起動

1. キャビネットを起動する。ベースイメージを pull し、イメージを作り直す。
   ```
   ./app_start.sh
   ```
1. 画面（学習者の一覧・バッジの一覧・提出者の一覧・CSV の書き出し）と、ウォレットからのバッジの提出を確認する。

## 5. 切り戻し

13 のデータはそのまま残っているので、コードを戻して起動し直します。

- 19 に切り替えたあとに提出されたバッジは、13 のデータにはありません。切り戻すと、その分は見えなくなります。切り戻すかどうかは、切り替えの直後（提出を受け付ける前）に決めるのが安全です。
- 19 に入ったデータを 13 に戻す手順は用意していません（新しい版のダンプは、古い版に流し込めないことがあります）。

1. アプリを止める。
   ```
   docker compose -f docker-compose.production.yml -p chilocabinet down
   ```
1. 19 で提出を受け付けたあとなら、19 の 2 つの表を SQL として控える（必要な行は、あとでこれを見て 13 に入れ直す）。`dump OK` と出ることを確かめる。受け付ける前なら飛ばす。
   ```
   docker compose -f docker-compose.production-db.yml exec -T db sh -c 'pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" --data-only --inserts -t users -t submitted_badges' > ~/chilocabinet-pg19-data.sql && echo "dump OK"
   chmod 600 ~/chilocabinet-pg19-data.sql
   ```
1. DB を止める。`app_stop.sh` が取るバックアップは 19 の版で、13 には流し込めない。しかも、その日の日付の控え（`DUMP_BACKUP_DIR` の `chilocabinet.dump_<日付>.tar.gz`）を上書きするので、先にその日の控えを別名に退避し、止めたあとで 19 のバックアップも別名にする。
   ```
   ( set -a; . ./.env; set +a; f="${DUMP_BACKUP_DIR:?}/chilocabinet.dump_$(date +%Y%m%d).tar.gz"; [ -e "$f" ] && sudo mv "$f" "${f%.tar.gz}-pg13.tar.gz"; true )
   ./app_stop.sh
   ls -l --time-style=full-iso /var/chilocabinet.dump
   ```
   `ls` の時刻が今であることを確かめてから、19 のバックアップを別名にする。時刻が古いときは、`app_stop.sh` のバックアップが失敗していて、`/var/chilocabinet.dump` は前に取ったものなので、付け替えずに次へ進む（19 のデータの控えは、手順 5 の 2 で取ったもの）。
   ```
   sudo mv /var/chilocabinet.dump /var/chilocabinet-pg19.dump
   ( set -a; . ./.env; set +a; f="${DUMP_BACKUP_DIR:?}/chilocabinet.dump_$(date +%Y%m%d).tar.gz"; [ -e "$f" ] && sudo mv "$f" "${f%.tar.gz}-pg19.tar.gz"; true )
   ```
1. 移行前のコードに戻して起動する。`<移行前のタグ>` は、移行の前に動いていたタグ（またはコミット）。
   ```
   git checkout <移行前のタグ>
   ./app_start.sh
   ```
   特定のタグやコミットを取り出すと、ブランチから外れた状態になる。あとで更新し直すときは、先に `git checkout <使っていたブランチ>` でブランチに戻ってから `git pull` する。
1. 19 のボリュームを消す。残しておくと、あとで移行し直すときに、確認（`check_pg19_migration.sh`）が移行済みと見なして通り、古い 19 のデータで動き始めてしまう。19 で提出を受け付けていたときは、手順 5 の 2 の控えがあることを確かめてから消す。名前は `docker volume ls` で確かめる（13 の `<プロジェクト名>_db_data` は消さない）。
   ```
   docker volume ls | grep db_data
   docker volume rm <プロジェクト名>_db_data_pg19
   ```
   移行し直すときは、この手順書の 1 から通す（手順 3 で、空の 19 の DB から作り直す）。

## 移行の前に、新しいコードで 19 の DB を起動してしまったとき

`docker compose -f docker-compose.production-db.yml up -d` などを新しいコードで実行すると、空の 19 の DB（`db_data_pg19`）ができ、確認（`check_pg19_migration.sh`）も通るようになります。13 のデータ（`db_data`）はそのまま残っているので、次の順で戻します。

1. 止める。
   ```
   docker compose -f docker-compose.production.yml -p chilocabinet down
   docker compose -f docker-compose.production-db.yml down
   ```
1. 19 で提出を受け付けていたら、手順 5 の 2 と同じ方法で控える（DB を一時的に起動して取る）。
1. 空の 19 のボリュームを消す。名前は `docker volume ls` で確かめる（`<プロジェクト名>_db_data_pg19`。13 の `<プロジェクト名>_db_data` は消さない）。
   ```
   docker volume ls | grep db_data
   docker volume rm <プロジェクト名>_db_data_pg19
   ```
1. 移行前のコードに戻して起動するか、この手順書の 1 から移行する。

## 6. 後片付け

しばらく運用して問題がなければ、13 のデータを消す（本番は `docker volume rm <プロジェクト名>_db_data`、開発環境は `postgresql/data/data`。`postgresql/data` の直下には `server_db_backup.sh` のダンプも出力されるので、フォルダごとは消さない）。消す前に、`/var/chilocabinet-pg13.dump` を別の場所に保管しておく。

ダンプには利用者のメールアドレスとバッジのデータが入っているので、保管の期間が過ぎたら消す（`/var/chilocabinet-pg13.dump`、切り戻しで作った `~/chilocabinet-pg19-data.sql` と `/var/chilocabinet-pg19.dump`）。

## 開発環境（docker-compose.dev-local.yml）

開発環境の DB は、19 では `postgresql/pg19` に新しく作られ、13 のデータ（`postgresql/data`）は見えなくなります。テストデータで足りるなら、起動後に `npx prisma db seed` で入れ直します。13 のデータを使い続けたいときは、更新の前に 13 でダンプを取り、19 の起動後に手順 3 の 2 と同じように流し込みます。
