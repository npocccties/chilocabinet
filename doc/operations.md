# 運用の手順

システム管理者（`.env.production` の `system_admin_eppns` の人）と、サーバーの担当者向けの手順です。

> `docker compose` のコマンドで `Found orphan containers (…-db-1)` という警告が出ることがありますが、無視してください。DB を別の設定ファイルで動かしているためで、異常ではありません。**すすめられている `--remove-orphans` は付けないでください**（DB のコンテナが消され、キャビネットが止まります）。

## 1. テナントを足す

システム管理者が、画面で行います。

1. `https://キャビネットのホスト/admin` を開き、`テナントを追加` を押す。
1. キーとテナント名を入れて追加する。
   - キーは URL に入る。英小文字・数字・ハイフンの 3〜32 文字で、先頭は英小文字。
   - **キーはあとから変えられず、完全に削除したあとも再び使えない。** 期間ごとにテナントを作るなら、期間を入れた名前にする（例：`univ-a-2027`）。
1. テナントの編集の画面で、職員の eppn を足す。
1. 編集の画面の「提出先の URL」をコピーし、ウォレットに登録する（次の 2）。
1. 職員に、学習者を登録してもらう（`学習者の設定`）。登録のない ID からの提出は断られる。

## 2. ウォレットに提出先を登録する

ウォレットのサーバーで、ウォレットの DB の `badge_consumers` に登録します。ウォレットの再起動は要りません。

`cabinet_url` は、編集の画面でコピーした `https://キャビネットのホスト/t/テナントのキー` です。**末尾に `/` を付けないでください**（ウォレットが後ろに `/api/v1/submission_badge` を足します）。下のコマンドは、この形でない URL を受け付けません。

どちらも、`=` のあとに値を入れてから実行します。空のままだと、エラーになって何も起きません。

### 新しく足す

```
NAME=''   # ウォレットに出る提出先の名前（例：A 大学）
URL=''    # 例：https://cabinet.example.org/t/univ-a-2027
```
```
docker compose -f docker-compose.production-db.yml exec -T db sh -c 'psql -v ON_ERROR_STOP=1 -v name="$1" -v url="$2" -U "$POSTGRES_USER" -d "$POSTGRES_DB"' sh "${NAME:?名前を入れてください}" "${URL:?URL を入れてください}" <<'SQL'
insert into badge_consumers (consumer_name, cabinet_url)
  select :'name', :'url' where :'url' ~ '^https://[^/]+/t/[a-z][a-z0-9-]{2,31}$'
    and not exists (select 1 from badge_consumers where cabinet_url = :'url');
select consumer_id, consumer_name, cabinet_url from badge_consumers order by consumer_id;
SQL
```
`INSERT 0 1` と出ることを確かめます。`INSERT 0 0` なら、URL の形が違うか、同じ URL の提出先がすでにあるので、足していません。

### 書き換える

先に今の内容を見て、書き換える行の番号（`consumer_id`）と、**今の URL を控えます**。
```
docker compose -f docker-compose.production-db.yml exec -T db sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -c "select consumer_id, consumer_name, cabinet_url from badge_consumers order by consumer_id"' < /dev/null
```
```
ID=''     # 書き換える行の consumer_id
URL=''    # 新しい URL
```
```
docker compose -f docker-compose.production-db.yml exec -T db sh -c 'psql -v ON_ERROR_STOP=1 -v id="$1" -v url="$2" -U "$POSTGRES_USER" -d "$POSTGRES_DB"' sh "${ID:?番号を入れてください}" "${URL:?URL を入れてください}" <<'SQL'
update badge_consumers set cabinet_url = :'url'
  where consumer_id = :'id' and :'url' ~ '^https://[^/]+/t/[a-z][a-z0-9-]{2,31}$';
select consumer_id, consumer_name, cabinet_url from badge_consumers order by consumer_id;
SQL
```
`UPDATE 1` と出ることと、書き換えた行を確かめます。`UPDATE 0` なら、番号か URL の形が違うので、何も変わっていません。

## 3. 期間が替わるとき

前の期間のテナントを使い続けず、新しいテナントを空から始めます。**CSV の書き出しは、提出先を切り替えたあとにします。** 先に書き出すと、書き出してから切り替えるまでの提出が、CSV に入らないまま残ります。

1. 新しいテナントを足し、職員と学習者を登録する（上の 1 の 1〜3 と 5）。編集の画面の「提出先の URL」を控えておく。
1. ウォレットの提出先の URL を、新しいテナントのものに書き換える（上の 2 の「書き換える」）。ここから、提出は新しいテナントに入る。
1. 数分おいてから（書き換えの直前に始まった提出が終わるのを待つ）、前の期間のテナントの職員が、CSV を書き出す。`使わないにする` と職員は見られなくなるので、必要なものが残っていないかも確かめる。
1. 前の期間のテナントを、`/admin` の編集の画面で `使わないにする`。提出も職員の利用も止まる（データは残る）。
1. 保管の期間が過ぎたら、`完全に削除` する（次の 4）。

## 4. テナントを完全に削除する

`使わないにする` にしたテナントだけを消せます。職員・トップの追加項目・学習者・提出されたバッジが消え、**元に戻せません**。

ふだんは、編集の画面の `完全に削除` で消します。

### 画面から消せないとき

画面からの削除は、1 つの処理を 45 秒で打ち切ります。打ち切られると「時間内に終わりませんでした」と出て、何も消えません。提出がとても多いテナントは、何度試しても同じところで止まるので、サーバーで SQL を実行して消します。

目安は、手元の測定（提出 2 万件・1 件 50KB・約 1GB で約 8 秒）からの推定で、提出 12 万件・6GB くらいからです。サーバーのディスクが遅いと、もっと少ない件数でも起きます。

1. キャビネットのサーバーで、バックアップを取る。`ls` の時刻が今で、大きさが 0 でないことを確かめる（違ったら、バックアップは失敗している。先に進まない）。
   ```
   ./server_db_backup.sh
   ls -l --time-style=full-iso /var/chilocabinet.dump
   ```
1. 消すテナントのキーを、`=` のあとに入れる。空のままだと、このあとのコマンドはエラーになって何も起きない。
   ```
   KEY=''
   ```
1. 消すテナントを確かめる。**名前が合っていて、状態が `inactive`（使わない）であること**を見る。`active` なら、先に画面で `使わないにする`。
   ```
   docker compose -f docker-compose.production-db.yml exec -T db sh -c 'psql -v ON_ERROR_STOP=1 -v key="$1" -U "$POSTGRES_USER" -d "$POSTGRES_DB"' sh "${KEY:?消すテナントのキーを入れてください}" <<'SQL'
   select t.tenant_name, t.status,
          (select count(*) from staff where tenant_id = t.tenant_id) as staff,
          (select count(*) from users where tenant_id = t.tenant_id) as learners,
          (select count(*) from submitted_badges where tenant_id = t.tenant_id) as submissions
     from tenants t where t.tenant_key = :'key';
   SQL
   ```
1. 消す。画面の削除と同じものを、1 つのトランザクションで消す。`inactive` のテナントでなければ、何も消えない。テナントの行は、キーを再び使わせないために残す（`tenants` の行は消さない）。
   ```
   docker compose -f docker-compose.production-db.yml exec -T db sh -c 'psql -v ON_ERROR_STOP=1 --single-transaction -v key="$1" -U "$POSTGRES_USER" -d "$POSTGRES_DB"' sh "${KEY:?消すテナントのキーを入れてください}" <<'SQL'
   create temp table purge_target on commit drop as
     select tenant_id from tenants where tenant_key = :'key' and status = 'inactive' for update;
   update tenants set status = 'deleted', updated_at = now() where tenant_id in (select tenant_id from purge_target);
   delete from staff where tenant_id in (select tenant_id from purge_target);
   delete from top_link_groups where tenant_id in (select tenant_id from purge_target);
   delete from users where tenant_id in (select tenant_id from purge_target);
   delete from submitted_badges where tenant_id in (select tenant_id from purge_target);
   SQL
   ```
   - 終わるまで、そのまま待つ。**Ctrl-C を押しても、削除は止まらない**（画面が戻っても、DB の中では最後まで進んで消える）。Ctrl-C を押したり、接続が切れたりしたときは、しばらくおいてから 3 の確かめで、状態と件数を見る。`inactive` のままなら、もう一度実行する。
   - `UPDATE 1` と出ることを確かめる。`UPDATE 0` なら、キーが違うか、`inactive` ではないので、何も消えていない。
1. 3 の確かめをもう一度実行し、状態が `deleted` で、件数がすべて 0 であることを見る。

消したデータの領域は、PostgreSQL があとで再利用します。ディスクの空きがすぐに増えるわけではありません。

消したテナントのデータは、バックアップには残ります。
- `/var/chilocabinet.dump` と、リポジトリの `postgresql/data/chilocabinet.dump`：次にバックアップを取るまで
- `DUMP_BACKUP_DIR` の控え：バックアップを毎日取っていれば、保持の日数（`DUMP_BACKUP_COUNT`）を過ぎたものから消える。取らなかった日があると、その分の古い控えは消えずに残るので、手で消す

## 5. 提出の回数の制限

提出の受け口は、ログインなしで誰でも送れます。大量に送りつけられてもキャビネットが止まらないよう、`nginx.conf` で、送り元の IP ごとに制限しています。

- 続けて受けるのは毎秒 30 件まで、一度に届いたときは 100 件ほどまで（`zone=submission`）
- 超えた分は 503。ウォレットは再試行し、それでも通らなければ「予期せぬエラーが発生しました」と出る

正しい提出が止まっていないかは、nginx のログで分かります。ウォレットのサーバーの IP で出ていたら、`nginx.conf` の `zone=submission` の `rate` と `burst` を大きくします。
```
docker compose -f docker-compose.production.yml -p chilocabinet logs web | grep "limiting requests" | grep 'zone "submission"'
```

`nginx.conf` を直したら、nginx のコンテナを作り直して反映します（数秒、画面と提出が止まります）。`web` が `Up` になっていることを確かめ、`Restarting` なら設定に誤りがあるので、ログを見て直します。
```
docker compose -f docker-compose.production.yml -p chilocabinet up -d --no-deps --force-recreate web
docker compose -f docker-compose.production.yml -p chilocabinet ps web
```

この制限は、nginx に送り元の IP が正しく届いていることが前提です。**切り替えのあとに一度、アクセスのログの先頭の IP が、送り元ごとに違うことを確かめてください。**
```
docker compose -f docker-compose.production.yml -p chilocabinet logs --no-log-prefix --tail 1000 web | grep -v 'limiting requests' | awk '{print $1}' | sort | uniq -c | sort -rn | head
```
手前にプロキシがあるときは、プロキシが `X-Forwarded-For` で渡す元の IP を使います（`nginx.conf` の `real_ip_header`。内部のネットワークの IP から届いたときだけ）。プロキシは 1 段で、元の IP を `X-Forwarded-For` の最後に付けるものを前提にしています。それでも全部同じ IP に見えるときは、手前のプロキシが元の IP を渡していないか、プロキシの IP が内部のものではないので、`set_real_ip_from` を見直してください。
