# 1. 動作環境
- OS: Unix 系（Windows では WSL 等をお使いください）
- Node.js: v26.13.1 以上の 26 系（LTS）
- PostgreSQL: 19（Docker のイメージ）
- nginx: 1.30（Docker のイメージ）
- Docker
- Docker Compose (v2)

本番の起動（`app_start.sh`）では、そのたびに Node・PostgreSQL・nginx のイメージを pull し、同じ系の新しいパッチ版を取り込みます。使ったイメージの版は `image-versions.log` に記録されます。

v1.2 のまま PostgreSQL を 13 から 19 に上げるときは、[doc/upgrade-postgresql-19.md](doc/upgrade-postgresql-19.md) の手順で移行します。

運用の手順書は、次の 2 つです。
- [doc/switch-to-tenants.md](doc/switch-to-tenants.md)：前の版（ベーシック認証、テナントなし）から切り替えるとき
- [doc/operations.md](doc/operations.md)：テナントと職員の足し方、期間が替わるとき、テナントの完全な削除、提出の回数の制限

# 2. setup
git clone実行後、ルートディレクトリで以下のコマンドを実行します。
```
./setup.sh
```

# 3. 開発
makeコマンドがインストールされていない場合は、適宜インストールしてください。

コンテナのビルド
```
docker compose -f docker-compose.dev-local.yml build
```

基盤の更新（Node 26・Next.js 16 など）の前から開発環境を使っている場合は、依存を入れたボリューム（`node_modules`）に古い版が残ります。ビルドの前に、ボリュームごと消してください。
```
docker compose -f docker-compose.dev-local.yml down -v
```

テナントに対応する前から開発環境を使っている場合は、DB の表の形が変わったので、DB を作り直してください（表は、データのフォルダ `postgresql/pg19` が空のときにだけ作られます。中のデータは消えます）。
```
docker compose -f docker-compose.dev-local.yml down
sudo rm -rf postgresql/pg19
docker compose -f docker-compose.dev-local.yml up -d
docker container exec chilocabinet-local-app npx prisma generate
docker container exec chilocabinet-local-app npx prisma db seed
docker compose -f docker-compose.dev-local.yml restart app
```

`next-env.d.ts` は Next.js が作り直すファイルなので、Git の管理から外しています。`next dev`・`next build` の前に型のチェック（`npx tsc --noEmit`）やエディターの型の表示を使うときは、先に `npx next typegen` を実行してください。

Next.js 16 の開発サーバー（`npm run dev`）は Turbopack で動きます。WSL や Mac の Docker で、ファイルを変えても画面が更新されない場合は、webpack とポーリングで動かしてください。
```
WATCHPACK_POLLING=true npx next dev --webpack
```

コンテナ起動（キャビネットアプリ開始）
```
docker compose -f docker-compose.dev-local.yml up -d
```

コンテナのdown（キャビネットアプリ停止）
```
docker compose -f docker-compose.dev-local.yml down
```

コンテナ起動と同時にキャビネットアプリが自動開始します、自動起動としたくない場合は

docker-compose.dev-local.yml ファイルの command: 行を以下のようにコメントアウトしてください。
```
# command: npm run dev
```

自動起動でない場合、コンテナ起動後にキャビネットアプリ起動するには以下の操作を行ってください。

app コンテナ内に移動
```
docker container exec -it chilocabinet-local-app sh
```

app コンテナ内でキャビネットアプリ起動
```
npm run dev
```

## 3-1. アプリケーションとDBとの連携
コンテナ起動後にDBの操作を行いたい場合は、app コンテナ内に移動した後、以下に記載している「prismaの使用方法」より、コマンドを実行してDBとの連携を行います。

## 3-2. prismaの使用方法
詳細に関しては[ドキュメント](https://www.prisma.io/docs/reference/api-reference/command-reference)を参照してください。

1. コンテナ起動後、以下のコマンドでDBのテーブル定義をschema.prismaに反映します。
```
npx prisma db pull
```

2. 立ち上げたDBコンテナへダミーデータを反映する場合は、以下のコマンドを使用してください。seed は表の全件を消してから入れ直すので、実行の前に、表示される接続先が開発用の DB であることを確かめてください。接続先（`DATABASE_URL`）は、Prisma 5 のときと同じく `.env` から読みます（`prisma.config.ts`）。Prisma 7 から DB には pg（`@prisma/adapter-pg`）でつなぐので、`DATABASE_URL` に付けた Prisma 独自の設定（`schema=`・`connection_limit`・`pool_timeout`）は効きません。
```
npx prisma db seed
```

seed は、テスト用のテナント（キー `test-tenant`。画面は `/t/test-tenant`）を作り、学習者と提出されたバッジのダミーデータを入れます。環境変数 `SEED_STAFF_EPPN` に eppn を入れて実行すると、その人をこのテナントの職員として登録します（例：`SEED_STAFF_EPPN=staff1@example.org npx prisma db seed`）。

3. [Prisma Studio](https://www.prisma.io/docs/concepts/components/prisma-studio)を起動します。（localhost:5555が起動する）
```
npx prisma studio
```

# 4. 開発サーバー（または本番サーバー）へのデプロイ

1. 下記をインストール
   * Docker
   * Docker Compose (v2)
   * Git  
1. 適当なディレクトリへ移動
   ```
   cd /work
   ```
1. chilocabinet のソースを取得
   ```
   git clone https://github.com/npocccties/chilocabinet.git
   ```
   * 既にディレクトリが存在するならば `sudo rm -rf chilocabinet` にて削除してください
1. chilocabinet へ移動
   ```
   cd chilocabinet
   ```
1. `*.sh` に権限付与
   ```
   sudo chmod 755 *.sh
   ```
1. ルートディレクトリで、setup.sh を実行する

1. ログインの設定
  `.env.production` に、ログインの公開鍵・送り先・システム管理者の eppn を設定する（職員は、起動したあとに `/admin` の画面で登録する）。<BR>
  参照「5-2. Next.jsアプリケーション用」「7. ログインと使える人」

1. デプロイ
   ```
   ./app_start.sh
   ```
   * 権限付与後の `app_start.sh` は何度でも実行可能です
   * v1.2 までの版から更新する場合は、この方法ではなく、[doc/switch-to-tenants.md](doc/switch-to-tenants.md) の手順で切り替えてください（空の DB で始まります）
   * 既存の環境を更新する場合は、ソースを更新（`git pull`）した後、`app_restart.sh` などを実行する前に、[5. 環境変数](#5-環境変数) の必須項目（`BADGE_VERIFIER_BUILD_CONTEXT`、`ALLOWED_FETCH_HOSTS`、`openbadge_verifier_url` など）を追加してください
      * 未設定のままだと、停止処理（`docker compose down`）も含めてエラーになります

1. 備考  
   コンテナ起動  
   ```
   chilocabinet/app_start.sh
   ```

   コンテナ停止  
   ```
   chilocabinet/app_stop.sh
   ```
   * DBが `/var/chilocabinet.dump` にバックアップされます  

   コンテナ再起動  
   ```
   chilocabinet/app_restart.sh
   ```
   * `app_stop.sh` と `app_start.sh` を呼びます

   Open Badge 検証サービスの監視

   ```
   chilocabinet/check_badge_verifier.sh
   ```

   * 検証サービス（`obv-validator`）が unhealthy になったら再起動して通知します。正常に戻らないまま再起動が上限（`BADGE_VERIFIER_MAX_RESTARTS`、既定3回）に達したら、再起動をやめて通知します（Docker の `restart: always` は unhealthy では再起動しないため）
   * 停止しているなど再起動の対象外の異常と、復旧したときも通知します（異常が続いている間、同じ通知は繰り返しません）
   * 通知先は `.env` の `BADGE_VERIFIER_ALERT_WEBHOOK_URL`（Slack）と `BADGE_VERIFIER_ALERT_MAIL_TO`（メール、ホストの `mail` コマンドを使用）で指定します
   * 検証サービスが止まっていても、キャビネットの他の機能は利用できます（バッジの提出の受付だけができなくなります）
   * cron で数分おきに実行してください（例：5分おき）

   ```
   */5 * * * * /path/to/chilocabinet/check_badge_verifier.sh >> /var/log/check_badge_verifier.log 2>&1
   ```

   DBのデータはvolumeによって保持されますが、万が一復元が必要な場合は後述のDBリストアコマンドを実行してください。

   DBバックアップ  
   ```
   chilocabinet/server_db_backup.sh
   ```
   * DBが `/var/chilocabinet.dump` にダンプ出力されます  
   * 上記ファイルは、環境変数 `DUMP_BACKUP_DIR` のディレクトリへ .tar.gz 形式で圧縮および格納されます
   * 古い圧縮ファイルは削除されます（環境変数 `DUMP_BACKUP_COUNT` で保持する期間を日数で指定）
   
   DBリストア  
   ```
   chilocabinet/server_db_restore.sh
   ```
   * `/var/chilocabinet.dump` にあるバックアップデータをもとにDBをリストア（復元）します  

   全てのコンテナログの確認  
   ```
   docker container logs -f 
   ```
   * -f の後ろにコンテナ名（chilocabinetやdb等）を入れると該当コンテナのみのログが見れます  

## 4-1. テストデータ作成（開発サーバー環境）
コンテナ起動後、chilocabinetに入り、下記を実行
```
npx prisma db seed
```

もしType Error等で失敗する場合は、`npx prisma generate`を実行してから再度上記のコマンドを実行してください。
※ ビルドキャッシュなどの影響で、稀にschema.prismaの中身がローカルのファイルと異なった状態でコピーされていることがあります。その場合はdockerのキャッシュを適宜削除して再度コンテナを起動してください。

`npx prisma generate` コマンド実行にroot権限が必要なためdockerコンテナ内にログインする場合は以下のコマンドを実行して下さい。

```
docker container exec -it u 0 chilocabinet sh
```

# 5. 環境変数
sampleに記載の値はダミー値です。 運用環境に合わせて適宜設定して下さい。

設定値で文字列中に空白を含む可能性のあるものに対しては "" (ダブルクォーテーション) を使用しています。

## 5-1. DB, ビルド時用
.env
| 変数名                               | 説明                                        | デフォルト値         | 必須/任意|
| :----------------------------------- | :------------------------------------------ | :------------------- | :-------- |
|SSL_CERTS_DIR|サーバー証明書の配置ディレクトリ<br>・ディレクトリの末尾には `/` は付与しないこと<br>・本番環境では下記の命名でファイルを配置しておくこと<br>　`signed.crt`: サーバー証明書<br>　`domain.key`: サーバー証明書の秘密鍵|-|必須|
|ALLOWED_HOSTS|公開ホスト名<br>本番リリースする際は本番サーバーのホスト名を設定してください|-|必須|
|DB_HOST|DBのホスト名|docker-compose.*.yml に記載されている`db`がホスト名|必須|
|DB_NAME|DB名|-|必須|
|DB_USER|DBのユーザ名|-|必須|
|DB_PASS|DBのパスワード|-|必須|
|DATABASE_URL|接続先データベースのURL|-|必須|
|LOG_LEVEL|ログレベル<br>'fatal', 'error', 'warn', 'info', 'debug', 'trace' or 'silent'|info|必須|
|LOG_MAX_SIZE|ログファイルサイズ<br>単位には k / m / g のいずれか指定|100m|必須|
|LOG_MAX_FILE|ログファイルの世代数|7|必須|
|DUMP_BACKUP_DIR|DBの圧縮ファイルのバックアップディレクトリ（絶対パス指定）<br>DBバックアップを実行すると `/var/chilocabinet.dump` をダンプ出力するが、そのダンプファイルを下記命名で圧縮したうえで左記ディレクトリに格納する<br>`chilocabinet.dump_{yyyyMMdd}.tar.gz`|/var/chilocabinet/db_dump_backup|必須|
|BADGE_VERIFIER_BUILD_CONTEXT|Open Badge検証サービス（openbadges-validator-core）のビルド元<br>Gitリポジトリ（`<リポジトリURL>#<タグ>`）またはローカルのディレクトリを指定する<br>Python 3.12 対応と取得先の制限を入れた fork（`https://github.com/npocccties/openbadges-validator-core.git`）を想定<br>ブランチを指定するとデプロイのたびに最新のコードでビルドされるため、本番ではタグを指定する|-|必須|
|ALLOWED_FETCH_HOSTS|Open Badge検証サービスが取得してよいホスト名（カンマ区切り、完全一致、https・443番ポートのみ）<br>バッジを発行するMoodleのホスト名を指定する（例：`lms.example.org`）|-|必須|
|BADGE_VERIFIER_ALERT_WEBHOOK_URL|検証サービスの異常・復旧を通知する Slack の Incoming Webhook の URL（`check_badge_verifier.sh` が使用）|-|任意|
|BADGE_VERIFIER_ALERT_MAIL_TO|検証サービスの異常・復旧を通知するメールの宛先（`check_badge_verifier.sh` が使用）|-|任意|
|BADGE_VERIFIER_MAX_RESTARTS|検証サービスが unhealthy のとき、正常に戻るまでに `check_badge_verifier.sh` が再起動する上限回数|`3`|任意|
|BADGE_VERIFIER_COMPOSE_PROJECT|`check_badge_verifier.sh` が監視する compose のプロジェクト名（`app_start.sh` の `-p` と同じ値）|`chilocabinet`|任意|
|DUMP_BACKUP_COUNT|DBの圧縮ファイルの保持日数<br>・保持日数を経過したDBの圧縮ファイルは削除される (例)1週間、保持したい場合は `7` を指定する<br>・削除の契機は、DBバックアップの実行時<br>・起点は昨日|7|必須|

## 5-2. Next.jsアプリケーション用
Next.jsアプリケーションでは、環境毎に以下のパターンで.envファイルを参照します。

| ファイル名 |	読み込まれるタイミング
| :--------- | :--------- | 
|.env.local |	毎回
|.env.development |	next dev 時のみ
|.env.production	| next start 時のみ

https://nextjs.org/docs/pages/building-your-application/configuring/environment-variables

以下の2つの環境変数の値を記述します。

.env.development

.env.production

| 変数名                               | 説明                                        | デフォルト値         |必須/任意|
| :----------------------------------- | :------------------------------------------ | :------------------- | :---- |
|baseURL|アプリケーション起動時のURL|http://localhost:3000|必須|
|NEXT_PUBLIC_HELP_LINK|ヘッダの「ヘルプ」をクリックした場合に開かれるURL|-|必須|
|orthros_login_key_base64|ログインの JWT（cookie の `session_cookie`。学認・Orthros の SP が発行）の署名を確かめる公開鍵（PEM の SPKI）を base64 にしたもの。ポータル・ウォレットと同じ値|-|必須|
|get_session_redirect_url|ログインしていないときの送り先（SP がログインさせ、`session_cookie` を付けて戻す）|/redirect|必須|
|logout_redirect_url|ログアウトのあとの送り先|/|必須|
|system_admin_eppns|システム管理者の eppn（カンマ区切り）。システム管理者は、学習者や提出されたバッジは見られない|-|任意|
|badge_data_request_retry_count|バッジデータ取得時のリトライ回数設定|-|必須|
|badge_data_request_retry_time|バッジデータ取得時のリトライ間隔（ms）設定|-|必須|
|openbadge_verifier_url|Open Badge検証サービス（openbadges-validator-core）の `/results` エンドポイントのURL<br>docker-compose.production.yml の検証サービスを使う場合は `http://obv-validator:8000/results`|-|必須|
|oepnbadge_verify_api_request_retry_count|openbadge検証用APIアクセス失敗時のリトライ回数設定|-|必須|
|oepnbadge_verify_api_request_retry_time|openbadge検証用APIアクセス失敗時のリトライ間隔（ms）設定|-|必須|
|resolve_did_request_retry_count|didの名前解決を行う際のリトライ回数設定|-|必須|
|resolve_did_request_retry_time|didの名前解決を行う際のリトライ間隔（ms）設定|-|必須|

## 5-3. nginxの設定
nginx.conf ファイルの以下箇所を編集します。

```   
server {
    #server_name example.org;    # 本番用に差し替えること
```

| 変数名                               | 説明                                        |必須/任意| 
| :----------------------------------- | :------------------------------------------ | :---- | 
|server/server_name|キャビネットWebアプリのドメイン名を指定します。|必須|

# 6.  configの設定値
/config/constants.ts に設定されている固定値

基本的に設定の変更は不要です。

```
export const EXPORT_CSV_VER="20231115";
```

| 変数名                               | 説明                                        | 
| :----------------------------------- | :------------------------------------------ | 
|EXPORT_CSV_VER|バッジ提出者リストCSVを出力する際にCSVバージョンカラムに設定される文字列です|

# 7. ログインと使える人
画面と API は、学認・Orthros でログインした人だけが使えます（ポータル・ウォレットと同じ仕組み）。ベーシック認証は使いません。
* ログインしていないときは、`get_session_redirect_url` へ送ります。SP でログインすると、`session_cookie`（JWT）が付いて戻ります。
* キャビネットには、複数の組織（テナント）が同居します。テナントどうしは独立したキャビネットとして扱い、互いのデータは見えません。
* 学習者の設定・バッジ提出状況の確認ができるのは、そのテナントの職員（DB の `staff` 表に eppn を登録した人）だけです。ログインしていても、どのテナントの職員でもなければ、「使う権限がありません」の画面を出します。
* 職員の画面は、テナントごとに `/t/テナントのキー`（トップ）、`/t/テナントのキー/learners`（学習者の設定）、`/t/テナントのキー/badges`（バッジ提出状況の確認）です。`/` は、職員として見られるテナントが 1 つならそのトップへ移り、2 つ以上なら選ぶ画面を出します。トップには、システム管理者が設定した追加項目（見出しとリンク）も並び、リンクは新しいタブで開きます。「学習者の設定」の見出しに付けるタイトルは、テナントの設定（`userlist_title`）から出します。
* システム管理者（`system_admin_eppns`）は、`/admin` の画面で、テナント（追加・名前などの変更・使う／使わない・完全に削除）、職員、トップの追加項目（見出しと、その中のリンク。並べ替えられます）を管理します。学習者や提出されたバッジは見られません（見るときは、そのテナントの職員として登録します）。テナントの編集の画面に、ウォレットに登録する提出先の URL を出します。完全に削除したテナントのキーは、予約として残り、もう使えません。ほかの管理者が先に変えた内容を、古い画面からの保存で上書きしないよう、保存のときに変える前の内容と比べ、違えば保存しません。
* 提出の受け口は、テナントごとに `/t/テナントのキー/api/v1/submission_badge` です。ウォレットの提出先の URL（`badge_consumers.cabinet_url`）を `https://キャビネットのホスト/t/テナントのキー` にします。ウォレットのサーバーから呼ばれるので、ログインなしで受け付けます（VC の署名とバッジの検証で守ります）。使わない・削除したテナントや、存在しないキーへの提出は、400・理由コード 100 で断ります。
* 画面の右上の「ログアウト」で、キャビネットの cookie を消して `logout_redirect_url` へ移ります。
* 誰が（eppn）どの画面・API を使ったかを、アプリのログに残します。

## 前の版（ベーシック認証）から切り替えるとき
前の版のデータは引き継がず、空から始めます。提出を受け付ける URL も変わるので、[doc/switch-to-tenants.md](doc/switch-to-tenants.md) の手順で切り替えてください。

# 8. 学習者の登録

* 注意

学習者リストの登録操作を行うと以前から登録されていたデータは削除されアップロードしたCSVファイルに記載されている
ユーザーのみ登録された状態になります。残したい学習者情報は新しく登録するCSVファイルにも合わせて記述する必要が
あります。

1. キャビネットアプリをデプロイ～起動します。
1. キャビネットアプリURLにブラウザからアクセスし（テナントを選ぶ画面が出たら、テナントを選びます）、トップの`学習者の設定`をクリックします。
1. `ファイルを選択`ボタンをクリックします。学習者登録するCSVファイルを選択します。
1. `学習者リストアップロード`ボタンをクリックします。
1. 表示されたダイアログの`OK`をクリックします。
1. 通信が正常に行われた場合学習者の一覧が更新されます。以前から登録されていたデータは削除されアップロードしたCSVファイルに記載されているユーザーのみ登録された状態になります。

選択するCSVファイルの形式について

* ファイル形式<br>カンマ区切りのテキスト形式（Comma-Separated Values）です。
* 拡張子<br>拡張子は[csv]です。
* 文字コード<br>文字コードはBOM付きのUTF-8です。`BOM: 0xEF 0xBB 0xBF`
* 改行コード<br>`<CR><LF>`です。
* ヘッダ行の有無<br>ヘッダ行が有りません。1行目からデータとして取り込みます。
* データフィールド内の制御文字の処理<br>以下の文字をデータフィールド内で使用しないで下さい。

| 文字コード                | グリフ  | コード値  |
| :------------------------ | :------ | :-------- |
| バックスラッシュ          | ¥       | 0x5c      |
| シングルクォーテーション  | '       | 0x27      |
| ダブルクォーテーション    | "       | 0x22      |
| バッククォーテーション    | `       | 0x60      |
| タブ                      | \t      | 0x09      |
| キャリッジリターン        | \c      | 0x0d      |
| ラインフィード            | \n      | 0x0a      |
| カンマ                    | ,       | 0x2c      |

* CSVファイルに含む項目は以下になります。

| 列   | 項目名  | 説明                     |
| :--- | :------ | :----------------------- |
| 1    | ID      | 学習者を示す一意な文字列 |
| 2    | 氏名    | 学習者の氏名（重複可能） |

# 9. 学習者・提出バッジデータの削除

学習者・提出バッジデータの削除方法

1. キャビネットアプリをデプロイ～起動します。
1. キャビネットアプリURLにブラウザからアクセスし（テナントを選ぶ画面が出たら、テナントを選びます）、トップの`バッジ提出状況の確認`をクリックします。
1. `全て削除`ボタンをクリックします。
1. 削除前に警告ダイアログが2回表示されますのでいずれも`はい全削除します`を選択します。
1. 通信が正常に行われた場合提出された能力バッジ情報が全てDBから削除されます。また登録されていた学習者の情報もDBから削除されます。

# 10 外部リクエスト時のリトライ回数、間隔設定
/configs/retry.ts に設定されている値は、環境変数によって定義された各外部サービスに対するリトライ回数とリトライ間隔を定義したファイルです。

下記の形式に合わせて、設定した環境変数をConfig関数として割り当ててください。
```
export const badgeDataConfig: RetryConfig = {
  count: Number(process.env.badge_data_request_retry_count),
  time: Number(process.env.badge_data_request_retry_time),
};
```

実際にリトライ処理を実装する場合は、以下のようにlib/retryRequest.ts に定義されている関数を使用してください。第一引数にPromiseを返却する関数、第二引数に先ほど定義したconfigデータを指定します。
```
    const { data } = await retryRequest(() => {
      return axios(options);
    }, badgeDataConfig);
```