# Moodle 4.5 のバッジの JSON（テスト用）

検証環境の Moodle 4.5 から取った応答を、架空の値に置き換えたものです。

| ファイル | 取った URL（ホストは置き換え後） |
|---|---|
| assertion.json | `/badges/assertion.php?b=<hash>&obversion=2`（授与。バッジと発行者が中に入っている） |
| badge.json | `/badges/badge_json.php?id=2`（関連づけが2つあるバッジ） |
| badge_without_alignments.json | `/badges/badge_json.php?id=1`（関連づけのないバッジ） |
| badge_deleted.json | 存在しないバッジの `/badges/badge_json.php?id=N`（取ったのは ID 6。4.5 は 200 でこのエラーを返す） |
| issuer.json | `/badges/issuer_json.php?id=2` |

置き換えたもの：

- ホスト → `lms45.example.org`
- 授与の hash → `0123456789abcdef0123456789abcdef01234567`
- 発行者の名前 → `テスト用の発行者`
- 受け取り手 → `learner1@example.org` とソルト `badges1700000000` から、`recipient.identity` を計算し直した
- 授与の中の画像（data URI）→ 1x1 の PNG

それ以外の項目の名前・形・値（日時を含む）は、取ったときのままです。

同じ内容の写しが、キャビネット（`chilocabinet` の `test/fixtures/moodle45/`）とウォレット（`chilowallet` の `test-server/fixtures/moodle45/`）にあります。片方を変えるときは、もう片方もそろえてください。
