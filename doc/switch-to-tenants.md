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

## 1. 事前の準備

1. 利用者に停止の時間を告知する。停止してからウォレットの書き換えが終わるまで、バッジの提出もできない。
1. 職員に、必要な CSV を前の版から書き出しておいてもらう（切り替えると、前のデータは画面から見えない）。
1. **ウォレットのほかに、キャビネットの `/api/v1/…` を呼んでいる仕組みがないかを確かめる。** あれば、切り替えのあとは動かない。サーバーで、送り元の IP とパスを数えると分かる。ウォレットのサーバーと、職員のブラウザのほかに、見覚えのない送り元がないかを見る。
   ```
   docker compose -f docker-compose.production.yml -p chilocabinet logs --no-log-prefix web | grep -v 'limiting requests' | grep ' /api/v1/' | awk '{print $1, $7}' | sort | uniq -c | sort -rn | head -30
   ```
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
1. 今動いている版を控えておく（切り戻しに使う）。
   ```
   git log -1 --format='%H %D'
   ```

## 2. 停止・バックアップ・コードの更新

1. アプリと nginx を止める（DB は動かしたままにする）。
   ```
   docker compose -f docker-compose.production.yml -p chilocabinet down
   ```
1. 前の版のデータを控える。切り戻しに使うので、`dump OK` と出ることと、表の一覧に `users`・`submitted_badges` が出ることを確かめる。**確かめるまで、先に進まない。**
   ```
   # ダンプには利用者のメールアドレスなどが入るので、ほかの人が読めない権限で作る（umask は ( ) の中だけ）
   ( umask 077; docker compose -f docker-compose.production-db.yml exec -T db sh -c 'pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Fc' > ~/chilocabinet-before-tenants.dump && echo "dump OK" )
   docker compose -f docker-compose.production-db.yml exec -T db pg_restore -l < ~/chilocabinet-before-tenants.dump | grep "TABLE DATA"
   ```
1. 前の版の環境変数を控える。
   ```
   cp -p .env.production ~/chilocabinet-before-tenants.env.production
   ```
1. コードを更新する。手での書き換えがあったときは、いったん退避してから更新し、戻す（「CONFLICT」と出たら止めて、手で入れ直す。退避した内容は `git stash list` に残る）。
   ```
   git stash push -m "サーバーの書き換え"   # 手での書き換えがあるときだけ
   git pull                                 # ブランチを切り替えるときは git fetch のあと git checkout <ブランチ>
   git stash pop                            # 手での書き換えがあるときだけ
   git diff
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

**前の版の学習者と提出されたバッジが、ここで消えます。** 手順 2 の 2 のダンプを確かめてから実行してください。

1. 表を作り直す。途中で失敗したら、元のまま残る。
   ```
   docker compose -f docker-compose.production-db.yml exec -T db sh -c 'psql -q -v ON_ERROR_STOP=1 --single-transaction -U "$POSTGRES_USER" -d "$POSTGRES_DB"' < sql/create_table.sql && echo "tables OK"
   ```
1. 表が 6 つ（`staff`・`submitted_badges`・`tenants`・`top_link_groups`・`top_links`・`users`）あることを確かめる。
   ```
   docker compose -f docker-compose.production-db.yml exec -T db sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -c "\dt"'
   ```

## 4. 起動して、テナントを作る

1. 起動する。
   ```
   ./app_start.sh
   ```
1. システム管理者が `https://キャビネットのホスト/admin` を開き、ログインして、テナントと職員を足す（[operations.md](operations.md) の 1）。
1. 職員が、学習者を登録する。

## 5. ウォレットの提出先を書き換える

ウォレットのサーバーで行います。

1. 今の提出先を控える（切り戻しに使う）。
   ```
   docker compose -f docker-compose.production-db.yml exec -T db sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -c "select consumer_id, consumer_name, cabinet_url from badge_consumers order by consumer_id"' | tee ~/badge_consumers-before-tenants.txt
   ```
1. 行ごとに、`cabinet_url` をテナントの URL に書き換える。やり方は [operations.md](operations.md) の 3 の 3。

## 6. 確認

- 職員がログインすると、自分のテナントのトップが開く。登録していない人は「使う権限がありません」になる。
- ウォレットから、登録した学習者のバッジを 1 件提出し、「バッジ提出状況の確認」に出る。
- CSV を書き出せる。
- 前の URL が使えない（`401` と出る）。
  ```
  curl -s -o /dev/null -w '%{http_code}\n' -X POST https://キャビネットのホスト/api/v1/submission_badge
  ```

## 7. 切り戻し

前の版のデータは手順 2 のダンプから戻します。**切り替えたあとに入ったデータは、前の版には引き継げません。** 切り戻すかどうかは、ウォレットの提出先を書き換える前（手順 5 の前）に決めるのが安全です。

1. アプリと nginx を止める。
   ```
   docker compose -f docker-compose.production.yml -p chilocabinet down
   ```
1. 切り替えたあとに提出を受け付けていたら、控えておく。`dump OK` と出ることを確かめる。
   ```
   ( umask 077; docker compose -f docker-compose.production-db.yml exec -T db sh -c 'pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Fc' > ~/chilocabinet-after-tenants.dump && echo "dump OK" )
   ```
1. 新しい表を消し、前の版のデータを戻す。`restore OK` と出ることを確かめる。
   ```
   docker compose -f docker-compose.production-db.yml exec -T db sh -c 'psql -q -v ON_ERROR_STOP=1 --single-transaction -U "$POSTGRES_USER" -d "$POSTGRES_DB" -c "drop table if exists top_links, top_link_groups, staff, submitted_badges, users, tenants cascade"' && \
   docker compose -f docker-compose.production-db.yml exec -T db sh -c 'pg_restore -U "$POSTGRES_USER" -d "$POSTGRES_DB" --exit-on-error' < ~/chilocabinet-before-tenants.dump && echo "restore OK"
   ```
1. 前の版のコードと環境変数に戻して起動する。`<前の版>` は、手順 1 で控えたもの。手での書き換えがあるときは、手順 2 と同じように退避して戻す。
   ```
   git checkout <前の版>
   cp -p ~/chilocabinet-before-tenants.env.production .env.production
   ./app_start.sh
   ```
1. ウォレットの提出先を書き換えていたら、手順 5 で控えた URL に戻す。

## 8. 後片付け

しばらく運用して問題がなければ、サーバーに残る前の版のものを消します。ダンプには利用者のメールアドレスとバッジのデータが入っているので、保管の期間が過ぎたら必ず消してください。

- ベーシック認証のファイル：`authfile/.htpasswd`
- ダンプと控え：`~/chilocabinet-before-tenants.dump`、`~/chilocabinet-before-tenants.env.production`、`~/chilocabinet-after-tenants.dump`（切り戻したとき）
