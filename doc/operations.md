# 運用の手順

システム管理者（`.env.production` の `system_admin_eppns` の人）と、サーバーの担当者向けの手順です。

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

`cabinet_url` は、編集の画面でコピーした `https://キャビネットのホスト/t/テナントのキー` です。**末尾に `/` を付けないでください**（ウォレットが後ろに `/api/v1/submission_badge` を足します）。

```
docker compose -f docker-compose.production-db.yml exec -T db sh -c 'psql -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$POSTGRES_DB"' <<'SQL'
insert into badge_consumers (consumer_name, cabinet_url)
  values ('A 大学', 'https://cabinet.example.org/t/univ-a-2027');
select consumer_id, consumer_name, cabinet_url from badge_consumers order by consumer_id;
SQL
```

## 3. 期間が替わるとき

前の期間のテナントを使い続けず、新しいテナントを空から始めます。

1. 前の期間の CSV の書き出しが終わっていることを、職員に確かめる。
1. 新しいテナントを足す（上の 1 の 1〜3 と 5）。
1. ウォレットの提出先の URL を、新しいテナントのものに書き換える。番号（`consumer_id`）は、上の 2 の `select` で確かめる。
   ```
   docker compose -f docker-compose.production-db.yml exec -T db sh -c 'psql -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$POSTGRES_DB"' <<'SQL'
   update badge_consumers set cabinet_url = 'https://cabinet.example.org/t/univ-a-2028' where consumer_id = 1;
   select consumer_id, consumer_name, cabinet_url from badge_consumers order by consumer_id;
   SQL
   ```
1. 前の期間のテナントを、`/admin` の編集の画面で `使わないにする`。提出も職員の利用も止まる（データは残る）。
1. 保管の期間が過ぎたら、`完全に削除` する（次の 4）。

## 4. テナントを完全に削除する

`使わないにする` にしたテナントだけを消せます。職員・トップの追加項目・学習者・提出されたバッジが消え、**元に戻せません**。

ふだんは、編集の画面の `完全に削除` で消します。

### 画面から消せないとき

画面からの削除は、1 つの処理を 45 秒で打ち切ります。打ち切られると「時間内に終わりませんでした」と出て、何も消えません。提出がとても多いテナントは、何度試しても同じところで止まるので、サーバーで SQL を実行して消します。

目安は、手元の測定（提出 2 万件・1 件 50KB・約 1GB で約 8 秒）からの推定で、提出 12 万件・6GB くらいからです。サーバーのディスクが遅いと、もっと少ない件数でも起きます。

1. キャビネットのサーバーで、バックアップを取る。
   ```
   ./server_db_backup.sh
   ```
1. 消すテナントを確かめる。`univ-a-2027` を、消すテナントのキーに変えて実行する。**名前が合っていて、状態が `inactive`（使わない）であること**を見る。`active` なら、先に画面で `使わないにする`。
   ```
   docker compose -f docker-compose.production-db.yml exec -T db sh -c 'psql -v ON_ERROR_STOP=1 -v key="$1" -U "$POSTGRES_USER" -d "$POSTGRES_DB"' sh univ-a-2027 <<'SQL'
   select t.tenant_name, t.status,
          (select count(*) from staff where tenant_id = t.tenant_id) as staff,
          (select count(*) from users where tenant_id = t.tenant_id) as learners,
          (select count(*) from submitted_badges where tenant_id = t.tenant_id) as submissions
     from tenants t where t.tenant_key = :'key';
   SQL
   ```
1. 消す。上と同じキーに変えて実行する。画面の削除と同じものを、1 つのトランザクションで消す。`inactive` のテナントでなければ、何も消えない。テナントの行は、キーを再び使わせないために残す（`tenants` の行は消さない）。
   ```
   docker compose -f docker-compose.production-db.yml exec -T db sh -c 'psql -v ON_ERROR_STOP=1 --single-transaction -v key="$1" -U "$POSTGRES_USER" -d "$POSTGRES_DB"' sh univ-a-2027 <<'SQL'
   create temp table purge_target on commit drop as
     select tenant_id from tenants where tenant_key = :'key' and status = 'inactive' for update;
   update tenants set status = 'deleted', updated_at = now() where tenant_id in (select tenant_id from purge_target);
   delete from staff where tenant_id in (select tenant_id from purge_target);
   delete from top_link_groups where tenant_id in (select tenant_id from purge_target);
   delete from users where tenant_id in (select tenant_id from purge_target);
   delete from submitted_badges where tenant_id in (select tenant_id from purge_target);
   SQL
   ```
   - 終わるまで、そのまま待つ。途中で止めたり、接続が切れたりしたときは、何も消えていないので、もう一度実行する。
   - `UPDATE 1` と出ることを確かめる。`UPDATE 0` なら、キーが違うか、`inactive` ではないので、何も消えていない。
1. 2 の確かめをもう一度実行し、状態が `deleted` で、件数がすべて 0 であることを見る。

消したデータの領域は、PostgreSQL があとで再利用します。ディスクの空きがすぐに増えるわけではありません。

バックアップ（`DUMP_BACKUP_DIR` の控えなど）には、消したテナントのデータが、保持の日数を過ぎるまで残ります。

## 5. 提出の回数の制限

提出の受け口は、ログインなしで誰でも送れます。大量に送りつけられてもキャビネットが止まらないよう、`nginx.conf` で、送り元の IP ごとに制限しています。

- 続けて受けるのは毎秒 30 件まで、一度に届いたときは 100 件ほどまで（`zone=submission`）
- 超えた分は 503。ウォレットは再試行し、それでも通らなければ「予期せぬエラーが発生しました」と出る

正しい提出が止まっていないかは、nginx のログで分かります。ウォレットのサーバーの IP で出ていたら、`rate` と `burst` を大きくします。
```
docker compose -f docker-compose.production.yml -p chilocabinet logs web | grep "limiting requests" | grep 'zone "submission"'
```

この制限は、nginx に送り元の IP が正しく届いていることが前提です。**切り替えのあとに一度、アクセスのログの先頭の IP が、送り元ごとに違うことを確かめてください。**
```
docker compose -f docker-compose.production.yml -p chilocabinet logs --no-log-prefix --tail 1000 web | grep -v 'limiting requests' | awk '{print $1}' | sort | uniq -c | sort -rn | head
```
手前に別のプロキシやロードバランサーがあると、すべてのアクセスが同じ IP に見え、まとめて制限されます。そのときは、元の IP を受け取る設定（`real_ip_header` など）も入れてください。
