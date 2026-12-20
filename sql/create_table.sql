drop table if exists top_links cascade;
drop table if exists top_link_groups cascade;
drop table if exists staff cascade;
drop table if exists submitted_badges cascade;
drop table if exists users cascade;
drop table if exists tenants cascade;
-- -----------------------------------------------------------------------------
-- テナント（提出を受け取る組織）。テナントどうしは独立したキャビネットとして扱う。
-- 完全に削除しても行は残し（status = 'deleted'）、キーを予約して再利用させない
create table tenants (
    tenant_id serial not null,                      -- テナントID
    tenant_key varchar(32) not null,                -- テナントのキー（URL に入る英小文字・数字・ハイフン）
    tenant_name varchar(256) not null,              -- テナント名
    userlist_title varchar(256) not null default '',-- 学習者一覧のタイトル
    status varchar(16) not null default 'active',   -- active（使う）／inactive（使わない）／deleted（完全に削除した）
    created_at timestamp not null default now(),    -- 作成日時
    updated_at timestamp not null default now(),    -- 更新日時
    primary key(tenant_id),
    unique(tenant_key),
    -- キーは英小文字・数字・ハイフンの 3〜32 文字で、先頭は英小文字（nginx の提出の受け口の location と同じ形）
    check (tenant_key ~ '^[a-z][a-z0-9-]{2,31}$'),
    check (status in ('active', 'inactive', 'deleted'))
);

-- 職員（学習者の設定・バッジ提出状況の確認ができる人）。1 人が複数のテナントに登録されてよい
create table staff (
    tenant_id integer not null references tenants(tenant_id),
    eppn varchar(256) not null,                     -- eppn（学認・Orthros のログインの JWT の eppn）
    memo varchar(256) not null default '',          -- メモ（氏名・所属など）
    created_at timestamp not null default now(),    -- 作成日時
    primary key(tenant_id, eppn)
);

create index on staff (
    eppn
);

-- トップの追加項目の見出し
create table top_link_groups (
    group_id serial not null,
    tenant_id integer not null references tenants(tenant_id),
    heading varchar(256) not null,                  -- 見出しのテキスト
    sort_order integer not null,                    -- 並び順
    primary key(group_id)
);

create index on top_link_groups (
    tenant_id, sort_order
);

-- トップの追加項目のリンク（見出しを消すと一緒に消える）
create table top_links (
    link_id serial not null,
    group_id integer not null references top_link_groups(group_id) on delete cascade,
    label varchar(256) not null,                    -- リンクのテキスト
    url text not null,                              -- リンクの URL
    sort_order integer not null,                    -- 並び順
    primary key(link_id)
);

create index on top_links (
    group_id, sort_order
);

-- 学習者（提出を受け付ける ID）。テナントごと。同じ ID が複数のテナントにあってよい
create table users (
    tenant_id integer not null references tenants(tenant_id),
    user_id varchar(256) not null,               -- ユーザーID(外部連携ID)
    user_name varchar(256) not null,             -- ユーザー氏名
    created_at timestamp not null,               -- 作成日時
    primary key(tenant_id, user_id)
);

-- 提出済みバッジ。テナントごと。学習者として登録されていない ID の提出もあるので、学習者への外部キーは張らない
create table submitted_badges (
    tenant_id integer not null references tenants(tenant_id),
    user_id varchar(256) not null,              -- ユーザーID(外部連携ID)
    user_email varchar(256) not null,           -- ユーザーEmail
    submitted_at timestamp not null,            -- 提出日時
    badge_name varchar(256) not null,           -- バッジ名
    badge_class_id text not null,               -- バッジクラスID
    badge_email varchar(256) not null,          -- バッジ所有者Email
    badge_issuer_name varchar(256) not null,    -- バッジ発行者名
    badge_description text,                     -- バッジ説明
    badge_data bytea not null,                  -- バッジデータ
    badge_issued_on timestamp,                  -- バッジ発行日時
    downloaded_at timestamp,                    -- ダウンロード日時
    primary key(tenant_id, user_id, submitted_at, badge_class_id)
);

create index on submitted_badges (
    tenant_id, badge_class_id
);

create index on submitted_badges (
    tenant_id, badge_name
);

create index on submitted_badges (
    tenant_id, downloaded_at
);
