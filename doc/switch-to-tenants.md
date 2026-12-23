# 前の版（ベーシック認証・テナントなし）からの切り替え

v1.2 までのキャビネットを、学認・Orthros のログインと、複数の組織（テナント）に対応した版に切り替えます。

- **次の期間の始まりに合わせて切り替えてください。** データは引き継がず、学習者も提出も空から始めます。
- 前の版のデータは消えません。新しい版は別の場所（Docker のボリューム）に DB を作るので、前の版に戻せば、また使えます。
- **提出を受け付ける URL が変わります。** 切り替えてから、ウォレットの提出先を書き換えるまで、提出はできません。

## 1. 事前の準備

1. 前の期間の CSV を、職員に書き出しておいてもらう（切り替えると、前のデータは画面から見えない）。
1. 学認・Orthros のログイン（SP）を、キャビネットのホストで使えるようにしておく。用意の仕方は、ポータル・ウォレットと同じ。
1. ウォレットのほかに、キャビネットの `/api/v1/…` を呼んでいる仕組みがないかを、連携しているシステムの担当者に確かめる。あれば、切り替えのあとは動かない。
1. キャビネットの手前に、別のプロキシやロードバランサーがないかを確かめる。あれば、[operations.md](operations.md) の 5 を先に読む。
1. システム管理者の eppn と、テナントのキー・名前・職員の eppn を決めておく（[operations.md](operations.md) の 1）。
1. 利用者に、停止の時間を知らせる。

## 2. 切り替える

キャビネットのサーバーで行います。

1. 今の版と、サーバーでの書き換え（`git status` の `M` の行）を控えておく。
   ```
   git log -1 --format='%h %D'
   git status --short
   git diff
   ```
1. 止めて、そのとき取られたバックアップに、前の版の名前を付ける（新しい版のバックアップと取り違えないため）。
   ```
   ./app_stop.sh
   sudo mv /var/chilocabinet.dump /var/chilocabinet-v1.2.dump
   ```
1. 前の版の環境変数を控える（戻すときに使う）。
   ```
   install -m 600 .env.production ~/chilocabinet-v1.2.env.production
   ```
1. 新しい版のコードにする。サーバーで書き換えたファイルがあって止まるときは、控えた差分を見ながら入れ直す。
   ```
   git fetch --tags
   git checkout <新しい版のタグかブランチ>
   ```
1. `.env.production` を直す（値の説明は README の「5-2」）。
   - 足す：`orthros_login_key_base64`、`get_session_redirect_url`、`logout_redirect_url`、`system_admin_eppns`
   - 消す：`NEXT_PUBLIC_USERLIST_TITLE`（テナントごとに、画面で設定する）
1. `nginx.conf` の `server_name` を、本番のホスト名にする。
1. 起動する。空の DB が自動でできる。`app`・`web` が `Up` になっていることを確かめる。
   ```
   ./app_start.sh
   docker compose -f docker-compose.production.yml -p chilocabinet ps
   ```
1. システム管理者が `https://キャビネットのホスト/admin` を開き、テナントと職員を足す。職員が学習者を登録する（[operations.md](operations.md) の 1）。
1. ウォレットの提出先の URL を、テナントのものに書き換える（[operations.md](operations.md) の 2 の「書き換える」）。**前の URL を控えておく。**

## 3. 確認

- 職員がログインすると、自分のテナントのトップが開く。登録していない人は「使う権限がありません」になる。
- ウォレットからバッジを 1 件提出し、「バッジ提出状況の確認」に出る。CSV を書き出せる。
- nginx のログの、送り元の IP が、送り元ごとに違う（[operations.md](operations.md) の 5）。

## 4. 前の版に戻す

うまくいかないときは、前の版に戻します。前の版のデータは、切り替える前のまま残っています。新しい版に入ったデータは、前の版には引き継げません。

1. 止めて、前の版のコードと環境変数に戻し、起動する。サーバーで書き換えたファイル（`nginx.conf` など）は、控えた差分を見ながら入れ直す。
   ```
   ./app_stop.sh
   sudo mv /var/chilocabinet.dump /var/chilocabinet-tenants.dump
   git checkout <前の版>
   ```
   ```
   cp ~/chilocabinet-v1.2.env.production .env.production
   ./app_start.sh
   ```
1. ウォレットの提出先を書き換えていたら、控えておいた前の URL に戻す。ウォレットのサーバーで、`=` のあとに値を入れて実行し、`UPDATE 1` と出ることを確かめる。
   ```
   ID=''     # 戻す行の consumer_id
   URL=''    # 前の URL（例：https://cabinet.example.org）
   ```
   ```
   docker compose -f docker-compose.production-db.yml exec -T db sh -c 'psql -v ON_ERROR_STOP=1 -v id="$1" -v url="$2" -U "$POSTGRES_USER" -d "$POSTGRES_DB"' sh "${ID:?番号を入れてください}" "${URL:?URL を入れてください}" <<'SQL'
   update badge_consumers set cabinet_url = :'url' where consumer_id = :'id' and :'url' ~ '^https://[^/]+$';
   select consumer_id, consumer_name, cabinet_url from badge_consumers order by consumer_id;
   SQL
   ```

もう一度切り替えると、前に試したときの新しい版のデータが、そのまま出てきます。要らないテナントは、画面で `完全に削除` してください。

## 5. 後片付け

しばらく使って、前の版に戻す必要がなくなったら消します。前の版のデータには、利用者のメールアドレスとバッジが入っているので、忘れずに消してください。

- 前の版の DB。名前を確かめて、`db_data_pg19`（と、あれば `db_data`）で終わるものを消す。**`db_data_tenants` は、新しい版のデータなので消さない。**
  ```
  docker volume ls | grep db_data
  docker volume rm <プロジェクト名>_db_data_pg19
  ```
- 切り替える前に取ったバックアップ（`/var/chilocabinet-v1.2.dump` と `DUMP_BACKUP_DIR`）
- 前の版に戻したことがあれば、そのときの `/var/chilocabinet-tenants.dump`
- `~/chilocabinet-v1.2.env.production` と、ベーシック認証の `authfile/.htpasswd`
