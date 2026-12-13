# Moodle 5.3 のバッジの JSON（テスト用）

検証環境の Moodle 5.3 から取った応答を、架空の値に置き換えたものです。5.2 以降の形の代表として使います。

運用では、次の 3 つの形が混ざります。

- 4.5 のまま（`../moodle45/`）
- 4.5 から 5.3 に上げた Moodle のバッジ（`*_upgraded.json`）。関連づけの URL は、上げる前の形（`/badges/badge_json.php?id=N`）のまま残る
- 5.3 で新しく作ったバッジ（`*_new.json`）。関連づけの URL は新しい形（`/badges/json/badge.php?id=N`）

| ファイル | 取った URL（ホストは置き換え後） |
|---|---|
| assertion_upgraded.json | `/badges/json/assertion.php?b=<hash>&obversion=v2p0`（上げたバッジの授与。旧い `/badges/assertion.php?b=<hash>&obversion=2` は、ここへ 303 で転送される） |
| assertion_new.json | 同じ形の URL（5.3 で新しく作ったバッジの授与） |
| badge_upgraded.json | `/badges/json/badge.php?id=2&obversion=v2p0`（`obversion` なしでも同じ応答） |
| badge_new.json | `/badges/json/badge.php?id=20&obversion=v2p0` |
| badge_old_url.json | 旧い形の `/badges/badge_json.php?id=2`。5.3 では `/badges/json/issuer.php?id=2` に 303 で転送され、**発行者の JSON** が返る |
| badge_deleted.json | 存在しないバッジの `/badges/json/badge.php?id=6&obversion=v2p0`（状態コード 410 とこの本文） |
| issuer.json | `/badges/json/issuer.php?obversion=v2p0&badgeid=2` |

4.5 からの主な違い：

- 授与の中のバッジの画像が、データ URI ではなく画像の URL になる
- 関連づけの項目名が `alignments` から `alignment` になる
- バッジの ID が `/badges/json/badge.php?id=N&obversion=v2p0` の形になる

置き換えたもの：

- ホスト → `lms53.example.org`
- 授与の hash → 上げたバッジは `0123456789abcdef0123456789abcdef01234567`（4.5 と同じ授与）、新しいバッジは `fedcba9876543210fedcba9876543210fedcba98`
- 発行者の名前 → `テスト用の発行者`
- 受け取り手 → `learner1@example.org` とソルト `badges1700000000` から、`recipient.identity` を計算し直した

それ以外の項目の名前・形・値（日時を含む）は、取ったときのままです。

同じ内容の写しが、キャビネット（`chilocabinet` の `test/fixtures/moodle53/`）とウォレット（`chilowallet` の `test-server/fixtures/moodle53/`）にあります。片方を変えるときは、もう片方もそろえてください。
