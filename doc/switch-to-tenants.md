# 前の版（ベーシック認証・テナントなし）からの切り替えの手順

v1.2 までのキャビネットを、学認・Orthros のログインと、複数の組織（テナント）の同居に対応した版に切り替えます。

**変わること**
- **データは引き継ぎません。** DB の表の形が変わるので、学習者も提出されたバッジも、空から始めます。
- 画面に入るのに、ベーシック認証の代わりに、学認・Orthros のログインを使います。職員は eppn で登録します。
- **提出を受け付ける URL が変わります。** ウォレットの提出先を同時に書き換えるまで、提出は失敗します。
  - 前：`https://キャビネットのホスト/api/v1/submission_badge`
  - 後：`https://キャビネットのホスト/t/テナントのキー/api/v1/submission_badge`

**前提**
- DB が PostgreSQL 19 で動いていること。13 のままなら、先に [upgrade-postgresql-19.md](upgrade-postgresql-19.md) の手順で上げる。
- 本番の前に、検証環境で同じ手順を通すこと。
- この切り替えでは `app_restart.sh` を使わず、この手順で進めること。表を作り直す前に新しい版を起動すると、画面も提出もエラーになる。

**進め方**
- コマンドの枠は、上から 1 つずつ実行し、書いてある結果を確かめてから次へ進む。違う結果が出たら、そこで止める。
- `<…>` のところは、実際の値に置き換える（置き換えないと、エラーになって何も起きない）。
- 前の版のコードには、この手順書が入っていない。**始める前に、手元にこの手順書と [operations.md](operations.md) を開いておく**（GitHub で見るか、控えておく）。
- 控えは、切り替えのたびに新しいフォルダに置き、その場所を変数 `W` に入れて使う。つなぎ直したときは、控えておいた場所を `W=<控えたフォルダ>` で入れ直す（空のままだと、コマンドはエラーになって何も起きない）。
- **途中でやめるときも、必ず「7. 切り戻し」で前の版に戻す**（`.env.production` も戻すため）。前の版を動かし直したら、次は手順 2 の最初からやり直す。その間に提出が増えているので、前の控えは使わない。

## 1. 事前の準備

1. 利用者に停止の時間を告知する。停止してからウォレットの書き換えが終わるまで、バッジの提出もできない。
1. 職員に、必要な CSV を前の版から書き出しておいてもらう（切り替えると、前のデータは画面から見えない）。
1. **ウォレットのほかに、キャビネットの `/api/v1/…` を呼んでいる仕組みがないかを確かめる。** あれば、切り替えのあとは動かない。サーバーで、送り元の IP とパスを数え、ウォレットのサーバーと、職員のブラウザのほかに、見覚えのない送り元がないかを見る。
   ```
   docker compose -f docker-compose.production.yml -p chilocabinet logs --no-log-prefix web | grep -v 'limiting requests' | grep ' /api/v1/' | awk '{print $1, $7}' | sort | uniq -c | sort -rn
   ```
   ログに残っているのは、コンテナを作り直したあとの分だけ。また、v1.2 はアプリの 3000 番をサーバーの外に開けていて、そこを直接呼ぶ相手は、このログに出ない（切り替えのあとは、3000 番にはつながらない）。月に 1 回だけ動くような仕組みもあるので、ログだけで決めず、連携しているシステムの担当者にも聞く。
1. キャビネットの画面を、ほかのサイトの枠（iframe）に埋め込んでいないかを確かめる。切り替えのあとは、埋め込みでは表示されない（リンクで開くのは今までどおり）。
1. 次を決めて、控えておく。
   - システム管理者の eppn
   - テナントごとの、キー・名前・職員の eppn（キーの決め方は [operations.md](operations.md) の 1）
   - ウォレットの提出先（`badge_consumers`）のどの行を、どのテナントに向けるか
1. ログインの SP（学認・Orthros）が、キャビネットのホストでも使えることを確かめる。ログインしていない人を `get_session_redirect_url`（既定は `/redirect`）へ送り、SP が `session_cookie` を付けて戻す。用意の仕方は、ポータル・ウォレットと同じ。
1. サーバーで、リポジトリのファイルを手で書き換えていないかを確かめる。`M` の行があれば、手順 2 で引き継ぐ。
   ```
   git status --short
   git diff
   ```
1. キャビネットの手前に、別のプロキシやロードバランサーがないかを確かめる。あると、提出の回数の制限が、全員まとめてかかる（[operations.md](operations.md) の 5）。
1. 今動いている版を控えておく（切り戻しに使う）。
   ```
   git log -1 --format='%H %D'
   ```

## 2. 停止・バックアップ・コードの更新

1. アプリと nginx を止める（DB は動かしたままにする）。
   ```
   docker compose -f docker-compose.production.yml -p chilocabinet down
   ```
1. 控えのフォルダを作る。表示された場所を控えておく。
   ```
   W=~/cabinet-switch-$(date +%Y%m%d-%H%M%S); mkdir -m 700 "$W" && echo "W=$W"
   ```
1. 前の版のデータを控える。切り戻しは、このダンプだけが頼りになる。`dump OK` と出ることを確かめる。
   ```
   # DB がまだ前の版（tenants の表がない）のときだけ取る。最後まで取れたときだけ before.dump の名前にする
   test "$(docker compose -f docker-compose.production-db.yml exec -T db sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -tAc "select count(*) from pg_tables where tablename = \$\$tenants\$\$"' < /dev/null)" = 0 && \
   docker compose -f docker-compose.production-db.yml exec -T db sh -c 'pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Fc' < /dev/null > "${W:?控えのフォルダを入れてください}"/before.dump.partial && \
   mv "$W/before.dump.partial" "$W/before.dump" && echo "dump OK"
   ```
   出ないときは、先に進まない。DB にすでに新しい版の表があるか（手順 3 のあと）、ダンプに失敗している。
1. ダンプの中身を確かめる。**合格するまで、先に進まない。**
   ```
   docker compose -f docker-compose.production-db.yml exec -T db pg_restore -f /dev/null < "${W:?控えのフォルダを入れてください}"/before.dump && echo "read OK"
   docker compose -f docker-compose.production-db.yml exec -T db pg_restore -l < "$W/before.dump" | grep "TABLE DATA"
   for t in users submitted_badges; do echo "$t ダンプ: $(docker compose -f docker-compose.production-db.yml exec -T db pg_restore -a -t $t -f - < "$W/before.dump" | sed -n '/^COPY /,/^\\\.$/p' | sed '1d;$d' | wc -l) DB: $(docker compose -f docker-compose.production-db.yml exec -T db sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -tAc "select count(*) from $1"' sh $t < /dev/null)"; done
   ```
   - `read OK` と出る（最後まで読める）。
   - `TABLE DATA` の行が、`submitted_badges` と `users` の **2 行だけ**出る。
   - 2 つの表とも、ダンプと DB の件数が**同じ**。件数は控えておく（切り戻したときに比べる）。
1. 前の版の環境変数を控える（鍵が入っているので、ほかの人が読めない権限にする）。`env OK` と出ることを確かめる。
   ```
   test ! -e "${W:?控えのフォルダを入れてください}"/env.production && install -m 600 .env.production "$W/env.production" && echo "env OK"
   ```
   このフォルダにすでに控えがあるときは、上書きしない（直したあとのものを、前の版の控えにしないため）。
1. 手での書き換えがあるか（`M` の行があるか）を見て、**あるときだけ**退避する。
   ```
   git status --short
   git stash push -m "サーバーの書き換え"
   ```
1. 切り替え先の版を取り出す。`<切り替え先の版>` は、テナントに対応した版のタグまたはブランチ。今のブランチのまま `git pull` しても、新しい版にはならないことがある。
   ```
   git fetch --tags && git checkout <切り替え先の版> && git log -1 --format='%h %D %s'
   ```
   ブランチを取り出したときは、続けて `git pull` で最新にする。
1. 退避したときだけ、書き換えを戻す。「CONFLICT」と出たら止めて、手で入れ直す（退避した内容は `git stash list` に残る）。
   ```
   git stash pop && git diff
   ```
1. `nginx.conf` に、ベーシック認証と、前の提出の受け口が残っていないかを確かめる（何も出なければよい）。`server_name` は、本番のホスト名にする。
   ```
   grep -n "auth_basic\|location /api/v1/submission_badge" nginx.conf
   ```
1. `.env.production` を直す（値の説明は README の「5-2」）。

   | 変数 | すること |
   | :-- | :-- |
   | `orthros_login_key_base64` | 足す。ポータル・ウォレットと同じ値 |
   | `get_session_redirect_url` | 足す |
   | `logout_redirect_url` | 足す |
   | `system_admin_eppns` | 足す。カンマ区切り |
   | `NEXT_PUBLIC_USERLIST_TITLE` | 消す（テナントごとに、画面で設定する） |

## 3. DB の表を作り直す

**前の版の学習者と提出されたバッジが、ここで消えます。** 手順 2 のダンプの確かめに合格してから実行してください。

1. 表を作り直す。新しい版の表の定義であること、ダンプがあること、**まだ作り直していないこと**を確かめてから実行される。`tables OK` と出なければ、何も変わっていない（すでに作り直してあるときも出ない。次の確かめで 6 つあれば、作り直しは済んでいる）。
   ```
   grep -q "create table tenants" sql/create_table.sql && test -s "${W:?控えのフォルダを入れてください}"/before.dump && \
   test "$(docker compose -f docker-compose.production-db.yml exec -T db sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -tAc "select count(*) from pg_tables where tablename = \$\$tenants\$\$"' < /dev/null)" = 0 && \
   docker compose -f docker-compose.production-db.yml exec -T db sh -c 'psql -q -v ON_ERROR_STOP=1 --single-transaction -U "$POSTGRES_USER" -d "$POSTGRES_DB"' < sql/create_table.sql && echo "tables OK"
   ```
1. 表が 6 つ（`staff`・`submitted_badges`・`tenants`・`top_link_groups`・`top_links`・`users`）あることを確かめる。
   ```
   docker compose -f docker-compose.production-db.yml exec -T db sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -c "\dt"' < /dev/null
   ```

## 4. 起動して、テナントを作る

1. 起動する。
   ```
   ./app_start.sh
   docker compose -f docker-compose.production.yml -p chilocabinet ps
   ```
   `app` と `web` が `Up` になっていることを確かめる（`app_start.sh` は、ビルドに失敗しても最後まで進むことがある）。
1. システム管理者が `https://キャビネットのホスト/admin` を開き、ログインして、テナントと職員を足す（[operations.md](operations.md) の 1）。
1. 職員が、学習者を登録する。

## 5. ウォレットの提出先を書き換える

ウォレットのサーバーで行います。

1. 今の提出先を控える（切り戻しに使う）。今の URL が出ることを確かめる。
   ```
   F=~/badge_consumers-$(date +%Y%m%d-%H%M%S).txt
   docker compose -f docker-compose.production-db.yml exec -T db sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -c "select consumer_id, consumer_name, cabinet_url from badge_consumers order by consumer_id"' < /dev/null > "$F" && cat "$F" && echo "$F"
   ```
1. 行ごとに、`cabinet_url` をテナントの URL に書き換える。やり方は [operations.md](operations.md) の 2 の「書き換える」。

## 6. 確認

- 職員がログインすると、自分のテナントのトップが開く。登録していない人は「使う権限がありません」になる。
- ウォレットから、登録した学習者のバッジを 1 件提出し、「バッジ提出状況の確認」に出る。
- CSV を書き出せる。
- nginx のログの、送り元の IP が、送り元ごとに違う（[operations.md](operations.md) の 5）。
- 前の URL が使えない（`401` と出る）。
  ```
  curl -s -o /dev/null -w '%{http_code}\n' -X POST https://キャビネットのホスト/api/v1/submission_badge
  ```

## 7. 切り戻し

前の版のデータは手順 2 のダンプから戻します。**切り替えたあとに入ったデータは、前の版には引き継げません。** 切り戻すかどうかは、ウォレットの提出先を書き換える前（手順 5 の前）に決めるのが安全です。

`W` には、この切り替えで作った控えのフォルダを入れておきます。

1. アプリと nginx を止める。
   ```
   docker compose -f docker-compose.production.yml -p chilocabinet down
   ```
1. 切り替えたあとに提出を受け付けていたら、控えておく。`dump OK` と出ることを確かめる。
   ```
   test "$(docker compose -f docker-compose.production-db.yml exec -T db sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -tAc "select count(*) from pg_tables where tablename = \$\$tenants\$\$"' < /dev/null)" = 1 && \
   ( umask 077; docker compose -f docker-compose.production-db.yml exec -T db sh -c 'pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Fc' < /dev/null > "${W:?控えのフォルダを入れてください}"/after.dump.partial ) && \
   mv "$W/after.dump.partial" "$W/after.dump" && echo "dump OK"
   ```
1. 新しい表を消し、前の版のデータを戻す。先にダンプが前の版のもので読めることを確かめ、だめなら何も消さずに止まる。`restore OK` と出ることを確かめる（出なければ、原因を直してもう一度実行できる）。
   ```
   docker compose -f docker-compose.production-db.yml exec -T db pg_restore -f /dev/null < "${W:?控えのフォルダを入れてください}"/before.dump && \
   test "$(docker compose -f docker-compose.production-db.yml exec -T db pg_restore -l < "$W/before.dump" | grep "TABLE DATA" | awk '{print $7}' | sort | xargs)" = "submitted_badges users" && \
   docker compose -f docker-compose.production-db.yml exec -T db sh -c 'psql -q -v ON_ERROR_STOP=1 --single-transaction -U "$POSTGRES_USER" -d "$POSTGRES_DB" -c "drop table if exists top_links, top_link_groups, staff, submitted_badges, users, tenants cascade"' < /dev/null && \
   docker compose -f docker-compose.production-db.yml exec -T db sh -c 'pg_restore -U "$POSTGRES_USER" -d "$POSTGRES_DB" --single-transaction' < "$W/before.dump" && echo "restore OK"
   ```
1. 件数が、手順 2 で控えたものと同じであることを確かめる。
   ```
   docker compose -f docker-compose.production-db.yml exec -T db sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -c "select (select count(*) from users) users, (select count(*) from submitted_badges) submitted_badges"' < /dev/null
   ```
1. 手での書き換え（手順 2 で直した `server_name` など）があるか（`M` の行があるか）を見て、**あるときだけ**退避する。退避しないと、次の `git checkout` が失敗する。
   ```
   git status --short
   git stash push -m "切り戻しの前の書き換え"
   ```
1. 前の版のコードと環境変数に戻す。`<前の版>` は、手順 1 で控えたもの。`code OK` と、前の版のコミットが出ることを確かめる。
   ```
   test -s "${W:?控えのフォルダを入れてください}"/env.production && git checkout <前の版> && cp "$W/env.production" .env.production && git log -1 --format='code OK: %h %D %s'
   ```
1. 退避したときだけ、書き換えを戻す。「CONFLICT」と出たら、手で入れ直す。
   ```
   git stash pop && git diff
   ```
1. 起動する。
   ```
   ./app_start.sh
   docker compose -f docker-compose.production.yml -p chilocabinet ps
   ```
   `app` と `web` が `Up` になっていることを確かめる。
1. ウォレットの提出先を書き換えていたら、手順 5 で控えた URL（`/t/…` の付かない形）に、行ごとに戻す。ウォレットのサーバーで、`=` のあとに値を入れて実行する。`UPDATE 1` と出ることを確かめる。
   ```
   ID=''     # 戻す行の consumer_id
   URL=''    # 控えた URL（例：https://cabinet.example.org）
   ```
   ```
   docker compose -f docker-compose.production-db.yml exec -T db sh -c 'psql -v ON_ERROR_STOP=1 -v id="$1" -v url="$2" -U "$POSTGRES_USER" -d "$POSTGRES_DB"' sh "${ID:?番号を入れてください}" "${URL:?URL を入れてください}" <<'SQL'
   update badge_consumers set cabinet_url = :'url' where consumer_id = :'id' and :'url' ~ '^https://[^/]+$';
   select consumer_id, consumer_name, cabinet_url from badge_consumers order by consumer_id;
   SQL
   ```
1. ウォレットから 1 件提出して、前の版の画面に出ることを確かめる。

## 8. 後片付け

しばらく運用して問題がなければ、サーバーに残る前の版のものを消します。ダンプには利用者のメールアドレスとバッジのデータが入っているので、保管の期間が過ぎたら必ず消してください。

- ベーシック認証のファイル：`authfile/.htpasswd`
- 手順書で作った控え：`~/cabinet-switch-<日時>` のフォルダ（中止や切り戻しをしたときは、その分も）。ウォレットのサーバーの `~/badge_consumers-<日時>.txt`
- 日々のバックアップのうち、切り替えの前に取ったもの：`DUMP_BACKUP_DIR` の `chilocabinet.dump_<日付>.tar.gz`（`/var/chilocabinet.dump` と、リポジトリの `postgresql/data/chilocabinet.dump` は、切り替えのあとにバックアップを取ると、新しい版のものに置き換わる）
