import {
  Alert,
  AlertIcon,
  Badge,
  Box,
  Button,
  Code,
  Divider,
  Flex,
  FormControl,
  FormHelperText,
  FormLabel,
  Heading,
  Input,
  Modal,
  ModalBody,
  ModalContent,
  ModalFooter,
  ModalHeader,
  ModalOverlay,
  Spinner,
  Stack,
  Table,
  Tbody,
  Td,
  Th,
  Thead,
  Tr,
  useDisclosure,
} from "@chakra-ui/react";
import axios from "axios";
import NextLink from "next/link";
import { useRouter } from "next/router";
import React, { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";

import { adminApi, adminTenantUrl } from "@/components/admin/adminApi";
import { AdminLayout } from "@/components/admin/AdminLayout";
import { LOAD_TIMEOUT_MS, errorMessageOf } from "@/components/apiError";
import { LoadFailure } from "@/components/LoadFailure";
import { AdminPageProps, requireSystemAdminPage } from "@/lib/auth";

import type { AdminTenantDetail } from "@/lib/adminDb";
import type { GetServerSideProps, NextPage } from "next";

type Notice = { status: "success" | "error"; message: string } | null;

// 操作は済んだが、そのあとの読み直しに失敗したときは、そのことを添える
const withReloadError = (done: string, reloadError: string | null): Notice =>
  reloadError
    ? { status: "error", message: `${done}。ただし、最新の内容を読み直せませんでした（${reloadError}）。画面を読み込み直してください` }
    : { status: "success", message: done };

// 操作に失敗し、そのあとの読み直しにも失敗したときは、画面の内容が古いかもしれないことを添える
const failureWithReloadError = (message: string, reloadError: string): Notice => ({
  status: "error",
  message: `${message}。最新の内容も読み直せませんでした（${reloadError}）。画面を読み込み直してください`,
});

const NoticeBox: React.FC<{ notice: Notice }> = ({ notice }) =>
  notice ? (
    <Alert status={notice.status}>
      <AlertIcon />
      {notice.message}
    </Alert>
  ) : null;

// テナントの編集（システム管理者）：基本の情報、提出先の URL、職員、トップの追加項目、使う／使わない、完全に削除
const EditTenant: NextPage<AdminPageProps> = (props) => {
  const router = useRouter();
  const tenantKey = typeof router.query.key === "string" ? router.query.key : "";

  // 読んだ結果は、どのキーのものかと一緒に持つ（URL のキーが変わったら、前のテナントの内容を出さない）
  const [loaded, setLoaded] = useState<{ key: string; tenant: AdminTenantDetail | null; error: string | null } | null>(null);

  const fetchTenant = useCallback(
    () =>
      adminApi
        .get<{ tenant: AdminTenantDetail }>(adminTenantUrl(tenantKey), { timeout: LOAD_TIMEOUT_MS })
        .then((res) => ({ key: tenantKey, tenant: res.data.tenant, error: null, notFound: false }))
        .catch((err) => {
          const notFound = axios.isAxiosError(err) && err.response?.status === 404;
          const error = notFound
            ? "テナントが見つかりません。ほかの管理者が完全に削除した可能性があります"
            : errorMessageOf(err);
          return { key: tenantKey, tenant: null, error, notFound };
        }),
    [tenantKey],
  );

  // 読み込みが重なったときは、最後に頼んだものの応答だけを使う（あとから届いた古い応答で上書きしない）。
  // URL のキーが変わったとき（戻る・進むなど）も、新しく読み込むので、前のキーの読み込みの応答は捨てられる
  const loadSeq = useRef(0);
  // 最後に頼んだ読み直し。追い越された読み直しは、これが終わるまで待つ（保存した側が、古い内容のまま入力を戻さないように）
  const latestLoad = useRef<Promise<string | null>>(Promise.resolve(null));

  // 今の URL のキー。前のキーの画面で始めた保存が、キーが変わったあとに終わっても、その読み直しをしないために使う
  const currentKey = useRef(tenantKey);
  useEffect(() => {
    currentKey.current = tenantKey;
  }, [tenantKey]);

  // 保存や職員の追加のあとに読み直す。読み直しに失敗したときは、今の内容を残して、誤りを返す（画面全体を誤りにしない）。
  // ただし、テナントがなくなっていた（404）ときは、内容を消して、そのことを出す（操作できるように見せたままにしない）
  const load = useCallback((): Promise<string | null> => {
    // 前のキーの画面の保存が、戻る・進むのあとに終わったときは、読み直さない（今のキーの読み込みを古いものとして捨てさせない）
    if (currentKey.current !== tenantKey) {
      return Promise.resolve(null);
    }
    const seq = ++loadSeq.current;
    const run = async (): Promise<string | null> => {
      const result = await fetchTenant();
      if (currentKey.current !== tenantKey) {
        return result.error;
      }
      if (seq !== loadSeq.current) {
        return latestLoad.current;
      }
      if (result.error && !result.notFound) {
        // まだこのキーの内容がない（戻る・進むで来たばかりで、その読み込みの応答を捨てた）ときは、誤りを出す（読み込み中のままにしない）
        setLoaded((prev) => (prev?.key === tenantKey ? prev : result));
      } else {
        setLoaded(result);
      }
      return result.error;
    };
    latestLoad.current = run();
    return latestLoad.current;
  }, [fetchTenant, tenantKey]);

  // 「もう一度読み込む」を押した回数（変わると読み直す）
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!tenantKey) {
      return;
    }
    const seq = ++loadSeq.current;
    latestLoad.current = fetchTenant().then((result) => {
      if (seq === loadSeq.current) {
        setLoaded(result);
      }
      return result.error;
    });
  }, [tenantKey, fetchTenant, attempt]);

  const current = loaded?.key === tenantKey ? loaded : null;
  const tenant = current?.tenant ?? null;
  const loadError = current?.error ?? null;

  return (
    <AdminLayout {...props}>
      <Flex alignItems={"center"} wrap={"wrap"} gap={4}>
        <Box fontWeight={"bold"} fontSize={"22px"} overflowWrap={"anywhere"}>
          {tenant ? tenant.name : "テナントの編集"}
        </Box>
        {tenant && (tenant.status === "active" ? <Badge colorScheme={"green"}>使う</Badge> : <Badge>使わない</Badge>)}
        <Button as={NextLink} href="/admin" variant={"ghost"} ml={"auto"}>
          テナントの一覧に戻る
        </Button>
      </Flex>
      {loadError && (
        <LoadFailure
          target="テナント"
          reason={loadError}
          onRetry={() => {
            setLoaded(null);
            setAttempt((n) => n + 1);
          }}
        />
      )}
      {!loadError && !tenant && <Spinner />}
      {tenant && (
        <>
          <BasicSection key={`basic:${tenant.key}`} tenant={tenant} onSaved={load} />
          <Divider />
          <SubmissionUrlSection tenantKey={tenant.key} />
          <Divider />
          <StaffSection tenant={tenant} onChanged={load} />
          <Divider />
          <TopLinksSection key={`links:${tenant.key}`} tenant={tenant} onSaved={load} />
          <Divider />
          <StatusSection tenant={tenant} onChanged={load} onPurged={() => router.push("/admin")} />
        </>
      )}
    </AdminLayout>
  );
};

//<---- 基本の情報 ---->

const BasicSection: React.FC<{ tenant: AdminTenantDetail; onSaved: () => Promise<string | null> }> = ({ tenant, onSaved }) => {
  const [name, setName] = useState(tenant.name);
  const [userlistTitle, setUserlistTitle] = useState(tenant.userlistTitle);
  const [notice, setNotice] = useState<Notice>(null);
  const [saving, setSaving] = useState(false);

  // 読み直しでサーバーの値が変わったら（自分の保存、ほかの管理者の変更）、入力欄もその値にする。
  // 古い値のまま保存して、ほかの管理者の変更を戻さないため（API でも、変える前の値で確かめて断る）
  const [synced, setSynced] = useState({ name: tenant.name, userlistTitle: tenant.userlistTitle });
  if (synced.name !== tenant.name || synced.userlistTitle !== tenant.userlistTitle) {
    // 入力欄で直していた内容が、読み直した内容とも違うときだけ知らせる（自分の保存の読み直しでは知らせない。
    // サーバーは前後の空白を除いて保存するので、除いてから比べる）
    // （SQL で前後に空白を付けて入れた値も、空白を除いて比べる）
    const inputDirty = name.trim() !== synced.name.trim() || userlistTitle.trim() !== synced.userlistTitle.trim();
    const inputMatches = name.trim() === tenant.name.trim() && userlistTitle.trim() === tenant.userlistTitle.trim();
    if (inputDirty && !inputMatches) {
      setNotice({ status: "error", message: "ほかの管理者が基本の情報を変えたため、最新の内容を読み直しました。保存していない変更は消えました" });
    }
    setSynced({ name: tenant.name, userlistTitle: tenant.userlistTitle });
    setName(tenant.name);
    setUserlistTitle(tenant.userlistTitle);
  }

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setSaving(true);
    setNotice(null);
    try {
      await adminApi.put(adminTenantUrl(tenant.key), {
        tenant_name: name,
        userlist_title: userlistTitle,
        before: { tenant_name: synced.name, userlist_title: synced.userlistTitle },
      });
      setNotice(withReloadError("保存しました", await onSaved()));
    } catch (err) {
      const message = errorMessageOf(err);
      setNotice({ status: "error", message });
      // ほかの管理者が先に変えたときなどに、古い内容のままにしない。読み直しが終わるまで入力を止めておく
      // （読み直しの前に打った内容が、読み直しで消えないように）
      const reloadError = await onSaved();
      if (reloadError) {
        setNotice(failureWithReloadError(message, reloadError));
      }
    }
    setSaving(false);
  };

  return (
    <form onSubmit={submit}>
      <Stack spacing={5} maxW={"560px"}>
        <Heading size={"md"}>基本の情報</Heading>
        <FormControl>
          <FormLabel>キー</FormLabel>
          <Box>{tenant.key}</Box>
          <FormHelperText>キーは変えられません。</FormHelperText>
        </FormControl>
        <FormControl isRequired>
          <FormLabel>テナント名</FormLabel>
          <Input value={name} onChange={(e) => setName(e.target.value)} maxLength={256} isDisabled={saving} />
        </FormControl>
        <FormControl>
          <FormLabel>学習者一覧のタイトル</FormLabel>
          <Input value={userlistTitle} onChange={(e) => setUserlistTitle(e.target.value)} maxLength={256} isDisabled={saving} />
          <FormHelperText>「学習者の設定」の画面の見出しの前に付けます。空なら付けません。</FormHelperText>
        </FormControl>
        <NoticeBox notice={notice} />
        <Box>
          <Button type="submit" colorScheme={"primary"} isLoading={saving}>
            保存
          </Button>
        </Box>
      </Stack>
    </form>
  );
};

//<---- 提出先の URL ---->

const noSubscribe = () => () => {};

// ウォレットに登録する提出先の URL。管理者のブラウザに出ている URL（公開の URL）から作る。
// サーバーの側で作ると、nginx の奥では https かどうかやホスト名が分からないため
const SubmissionUrlSection: React.FC<{ tenantKey: string }> = ({ tenantKey }) => {
  // サーバーでの描画では空にし、ブラウザで URL を出す
  const origin = useSyncExternalStore(
    noSubscribe,
    () => window.location.origin,
    () => "",
  );
  const [copyState, setCopyState] = useState<"idle" | "copied" | "failed">("idle");

  const url = origin ? `${origin}/t/${tenantKey}` : "";

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      setCopyState("copied");
    } catch {
      // http の画面などでは、ブラウザがコピーを許さない
      setCopyState("failed");
    }
  };

  return (
    <Stack spacing={3}>
      <Heading size={"md"}>提出先の URL（ウォレットに登録する）</Heading>
      <Flex alignItems={"center"} gap={4} wrap={"wrap"}>
        <Code fontSize={"md"} px={2} py={1} userSelect={"all"}>
          {url}
        </Code>
        <Button flexShrink={0} size={"sm"} onClick={copy} isDisabled={!url}>
          {copyState === "copied" ? "コピーしました" : "コピー"}
        </Button>
      </Flex>
      {copyState === "failed" && <Box color={"status.danger"}>コピーできませんでした。URL を選んでコピーしてください。</Box>}
      <Box fontSize={"sm"} color={"gray.600"}>
        この画面を開いている URL から作ります。ウォレットの利用者が使う公開の URL で開いてください。
      </Box>
    </Stack>
  );
};

//<---- 職員 ---->

const StaffSection: React.FC<{ tenant: AdminTenantDetail; onChanged: () => Promise<string | null> }> = ({ tenant, onChanged }) => {
  const [eppn, setEppn] = useState("");
  const [memo, setMemo] = useState("");
  const [notice, setNotice] = useState<Notice>(null);
  const [busy, setBusy] = useState(false);

  const add = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setNotice(null);
    try {
      await adminApi.post(adminTenantUrl(tenant.key, "staff"), { eppn, memo });
      setEppn("");
      setMemo("");
      setNotice(withReloadError("職員を足しました", await onChanged()));
    } catch (err) {
      setNotice({ status: "error", message: errorMessageOf(err) });
      // ほかの管理者が先に変えたときなどに、古い内容のままにしない
      void onChanged();
    }
    setBusy(false);
  };

  const remove = async (target: string) => {
    if (!window.confirm(`${target} を、このテナントの職員から外しますか？`)) {
      return;
    }
    setBusy(true);
    setNotice(null);
    try {
      await adminApi.delete(adminTenantUrl(tenant.key, "staff"), { data: { eppn: target } });
      setNotice(withReloadError("職員から外しました", await onChanged()));
    } catch (err) {
      setNotice({ status: "error", message: errorMessageOf(err) });
      // ほかの管理者が先に変えたときなどに、古い内容のままにしない
      void onChanged();
    }
    setBusy(false);
  };

  return (
    <Stack spacing={4}>
      <Heading size={"md"}>職員</Heading>
      {tenant.staff.length === 0 ? (
        <Box>まだ職員はいません。</Box>
      ) : (
        <Box overflowX={"auto"}>
          <Table size={"sm"}>
            <Thead>
              <Tr>
                <Th>eppn</Th>
                <Th>メモ</Th>
                <Th />
              </Tr>
            </Thead>
            <Tbody>
              {tenant.staff.map((row) => (
                <Tr key={row.eppn}>
                  <Td>{row.eppn}</Td>
                  <Td>{row.memo}</Td>
                  <Td textAlign={"right"}>
                    <Button size={"sm"} variant={"outline"} colorScheme={"red"} onClick={() => remove(row.eppn)} isDisabled={busy}>
                      削除
                    </Button>
                  </Td>
                </Tr>
              ))}
            </Tbody>
          </Table>
        </Box>
      )}
      <form onSubmit={add}>
        <Flex gap={3} alignItems={"flex-end"} wrap={"wrap"}>
          <FormControl isRequired maxW={"320px"}>
            <FormLabel>eppn</FormLabel>
            <Input value={eppn} onChange={(e) => setEppn(e.target.value)} maxLength={256} placeholder="ID@スコープ" />
          </FormControl>
          <FormControl maxW={"260px"}>
            <FormLabel>メモ（氏名・所属など）</FormLabel>
            <Input value={memo} onChange={(e) => setMemo(e.target.value)} maxLength={256} />
          </FormControl>
          <Button type="submit" isLoading={busy}>
            追加
          </Button>
        </Flex>
      </form>
      <NoticeBox notice={notice} />
    </Stack>
  );
};

//<---- トップの追加項目 ---->

type DraftLink = { id: number; label: string; url: string };
type DraftGroup = { id: number; heading: string; links: DraftLink[] };

// 並べ替えても入力欄が入れ替わらないよう、見出しとリンクに画面の中だけの番号を付ける
let nextDraftId = 0;
const draftId = () => ++nextDraftId;

const toDraft = (groups: AdminTenantDetail["topLinks"]): DraftGroup[] =>
  groups.map((group) => ({
    id: draftId(),
    heading: group.heading,
    links: group.links.map((link) => ({ id: draftId(), label: link.label, url: link.url })),
  }));

// 送る形にする。サーバーと同じく前後の空白を除く（読み直した内容と比べるときに、空白の違いで別のものと見なさないため）
const trimmedLinks = (groups: AdminTenantDetail["topLinks"]): AdminTenantDetail["topLinks"] =>
  groups.map((group) => ({
    heading: group.heading.trim(),
    links: group.links.map(({ label, url }) => ({ label: label.trim(), url: url.trim() })),
  }));

const fromDraft = (groups: DraftGroup[]): AdminTenantDetail["topLinks"] => trimmedLinks(groups);

/** 並びの i 番目を、i + step 番目と入れ替える（端を越えるときはそのまま） */
const moved = <T,>(items: T[], i: number, step: -1 | 1): T[] => {
  const j = i + step;
  if (j < 0 || j >= items.length) {
    return items;
  }
  const next = [...items];
  [next[i], next[j]] = [next[j], next[i]];
  return next;
};

const emptyLink = (): DraftLink => ({ id: draftId(), label: "", url: "" });

// 見出しとリンクを画面の中で直してから、「保存」でまとめて置き換える
const TopLinksSection: React.FC<{ tenant: AdminTenantDetail; onSaved: () => Promise<string | null> }> = ({ tenant, onSaved }) => {
  const [draft, setDraft] = useState<DraftGroup[]>(() => toDraft(tenant.topLinks));
  const [notice, setNotice] = useState<Notice>(null);
  const [saving, setSaving] = useState(false);

  // 読み直しでサーバーの内容が変わったら（自分の保存、ほかの管理者の変更）、画面の内容もそれにする。
  // synced はサーバーの値のまま持つ（保存のときに、変える前の内容として送る）。画面の内容と比べるときは、
  // 両方とも前後の空白を除いた形にそろえる（SQL で空白を付けて入れた値を、直していないのに直したと見なさない）
  const serverKey = JSON.stringify(tenant.topLinks);
  const [synced, setSynced] = useState(serverKey);
  const comparable = (key: string) => JSON.stringify(trimmedLinks(JSON.parse(key)));
  if (synced !== serverKey) {
    // 画面で直していた内容が、読み直した内容とも違うときだけ知らせる（自分の保存の読み直しでは知らせない）
    const draftKey = JSON.stringify(fromDraft(draft));
    if (draftKey !== comparable(synced) && draftKey !== comparable(serverKey)) {
      setNotice({ status: "error", message: "ほかの管理者が追加項目を変えたため、最新の内容を読み直しました。保存していない変更は消えました" });
    }
    setSynced(serverKey);
    setDraft(toDraft(tenant.topLinks));
  }
  const dirty = JSON.stringify(fromDraft(draft)) !== comparable(synced);

  // 画面で直したら、前の保存の結果の知らせは消す（直したあとも「保存しました」と出したままにしない）
  const edit = (change: (groups: DraftGroup[]) => DraftGroup[]) => {
    setNotice(null);
    setDraft(change);
  };

  const updateGroup = (groupId: number, change: (group: DraftGroup) => DraftGroup) =>
    edit((groups) => groups.map((group) => (group.id === groupId ? change(group) : group)));
  const updateLink = (groupId: number, linkId: number, change: Partial<DraftLink>) =>
    updateGroup(groupId, (group) => ({
      ...group,
      links: group.links.map((link) => (link.id === linkId ? { ...link, ...change } : link)),
    }));

  const save = async () => {
    setSaving(true);
    setNotice(null);
    try {
      await adminApi.put(adminTenantUrl(tenant.key, "top-links"), { groups: fromDraft(draft), before: JSON.parse(synced) });
      setNotice(withReloadError("保存しました", await onSaved()));
    } catch (err) {
      const message = errorMessageOf(err);
      setNotice({ status: "error", message });
      // ほかの管理者が先に変えたときなどに、古い内容のままにしない。読み直しが終わるまで入力を止めておく
      // （読み直しの前に打った内容が、読み直しで消えないように）
      const reloadError = await onSaved();
      if (reloadError) {
        setNotice(failureWithReloadError(message, reloadError));
      }
    }
    setSaving(false);
  };

  return (
    <Stack spacing={4}>
      <Heading size={"md"}>トップの追加項目</Heading>
      <Box fontSize={"sm"} color={"gray.600"}>
        職員の画面のトップに、見出しとリンクを並べます。リンクは新しいタブで開きます。URL は https:// か http:// で始まるものだけです。
      </Box>
      {/* 保存の間は直させない（保存中に直した内容が、読み直しで消えないように） */}
      <Box as="fieldset" disabled={saving} border={"none"} p={0} m={0} minW={0}>
        <Stack spacing={4}>
          {draft.length === 0 && <Box>まだ追加項目はありません。</Box>}
          {draft.map((group, i) => (
            <Stack key={group.id} spacing={3} borderWidth={"1px"} borderRadius={"md"} p={4}>
              <Flex gap={2} alignItems={"flex-end"} wrap={"wrap"}>
                <FormControl isRequired maxW={"360px"}>
                  <FormLabel>見出し</FormLabel>
                  <Input
                    value={group.heading}
                    onChange={(e) => updateGroup(group.id, (g) => ({ ...g, heading: e.target.value }))}
                    maxLength={256}
                  />
                </FormControl>
                <Button size={"sm"} onClick={() => edit((groups) => moved(groups, i, -1))} isDisabled={i === 0}>
                  見出しを上へ
                </Button>
                <Button size={"sm"} onClick={() => edit((groups) => moved(groups, i, 1))} isDisabled={i === draft.length - 1}>
                  見出しを下へ
                </Button>
                <Button
                  size={"sm"}
                  variant={"outline"}
                  colorScheme={"red"}
                  onClick={() => edit((groups) => groups.filter((g) => g.id !== group.id))}
                >
                  見出しを削除
                </Button>
              </Flex>
              {group.links.map((link, j) => (
                <Flex key={link.id} gap={2} alignItems={"flex-end"} wrap={"wrap"} pl={4}>
                  <FormControl isRequired maxW={"240px"}>
                    <FormLabel fontSize={"sm"}>リンクのテキスト</FormLabel>
                    <Input
                      size={"sm"}
                      value={link.label}
                      onChange={(e) => updateLink(group.id, link.id, { label: e.target.value })}
                      maxLength={256}
                    />
                  </FormControl>
                  <FormControl isRequired maxW={"360px"}>
                    <FormLabel fontSize={"sm"}>URL</FormLabel>
                    <Input
                      size={"sm"}
                      value={link.url}
                      onChange={(e) => updateLink(group.id, link.id, { url: e.target.value })}
                      maxLength={2048}
                      placeholder="https://"
                    />
                  </FormControl>
                  <Button
                    size={"sm"}
                    onClick={() => updateGroup(group.id, (g) => ({ ...g, links: moved(g.links, j, -1) }))}
                    isDisabled={j === 0}
                  >
                    上へ
                  </Button>
                  <Button
                    size={"sm"}
                    onClick={() => updateGroup(group.id, (g) => ({ ...g, links: moved(g.links, j, 1) }))}
                    isDisabled={j === group.links.length - 1}
                  >
                    下へ
                  </Button>
                  <Button
                    size={"sm"}
                    variant={"outline"}
                    colorScheme={"red"}
                    onClick={() => updateGroup(group.id, (g) => ({ ...g, links: g.links.filter((l) => l.id !== link.id) }))}
                  >
                    削除
                  </Button>
                </Flex>
              ))}
              <Box pl={4}>
                <Button size={"sm"} variant={"outline"} onClick={() => updateGroup(group.id, (g) => ({ ...g, links: [...g.links, emptyLink()] }))}>
                  リンクを追加
                </Button>
              </Box>
            </Stack>
          ))}
          <Box>
            <Button
              variant={"outline"}
              onClick={() => edit((groups) => [...groups, { id: draftId(), heading: "", links: [emptyLink()] }])}
            >
              見出しを追加
            </Button>
          </Box>
        </Stack>
      </Box>
      <NoticeBox notice={notice} />
      <Flex gap={3}>
        <Button colorScheme={"primary"} onClick={save} isLoading={saving} isDisabled={!dirty}>
          保存
        </Button>
        <Button variant={"ghost"} onClick={() => edit(() => toDraft(tenant.topLinks))} isDisabled={!dirty || saving}>
          保存していない変更を取り消す
        </Button>
      </Flex>
    </Stack>
  );
};

//<---- 使う／使わない、完全に削除 ---->

const StatusSection: React.FC<{
  tenant: AdminTenantDetail;
  onChanged: () => Promise<string | null>;
  onPurged: () => void;
}> = ({ tenant, onChanged, onPurged }) => {
  const [notice, setNotice] = useState<Notice>(null);
  const [busy, setBusy] = useState(false);
  const purgeDialog = useDisclosure();
  const [confirmKey, setConfirmKey] = useState("");
  const [purgeError, setPurgeError] = useState<string | null>(null);

  const toggle = async () => {
    const next = tenant.status === "active" ? "inactive" : "active";
    const question =
      next === "inactive"
        ? "使わないにすると、職員はこのテナントの画面を開けなくなり、ウォレットからの提出も受け付けなくなります（データは残ります）。使わないにしますか？"
        : "使うに戻しますか？";
    if (!window.confirm(question)) {
      return;
    }
    setBusy(true);
    setNotice(null);
    try {
      await adminApi.put(adminTenantUrl(tenant.key, "status"), { status: next });
      setNotice(withReloadError(next === "inactive" ? "使わないにしました" : "使うに戻しました", await onChanged()));
    } catch (err) {
      setNotice({ status: "error", message: errorMessageOf(err) });
      // ほかの管理者が先に変えたときなどに、古い内容のままにしない
      void onChanged();
    }
    setBusy(false);
  };

  const openPurge = () => {
    setConfirmKey("");
    setPurgeError(null);
    purgeDialog.onOpen();
  };

  const purge = async () => {
    setBusy(true);
    setPurgeError(null);
    try {
      await adminApi.delete(adminTenantUrl(tenant.key), { data: { tenant_key: confirmKey } });
      purgeDialog.onClose();
      onPurged();
    } catch (err) {
      // 時間切れ（503・504）は、データが多すぎて、何度試しても終わらないことがある
      const timedOut = axios.isAxiosError(err) && [503, 504].includes(err.response?.status ?? 0);
      setPurgeError(
        errorMessageOf(err) +
          (timedOut ? "。繰り返し失敗するときは、データが多く、画面からは消せないことがあります。その場合は、運用の手順書の方法で消してください" : ""),
      );
      void onChanged();
      setBusy(false);
    }
  };

  return (
    <Stack spacing={4}>
      <Heading size={"md"}>使う／使わない</Heading>
      <Flex gap={4}>
        <Button onClick={toggle} isLoading={busy}>
          {tenant.status === "active" ? "使わないにする" : "使うに戻す"}
        </Button>
        {tenant.status === "inactive" && (
          <Button colorScheme={"red"} onClick={openPurge} isDisabled={busy}>
            完全に削除
          </Button>
        )}
      </Flex>
      <NoticeBox notice={notice} />

      {/* 削除の送信中は閉じさせない（閉じても削除は進むので、結果が見えなくなる） */}
      <Modal isOpen={purgeDialog.isOpen} onClose={purgeDialog.onClose} closeOnEsc={!busy} closeOnOverlayClick={!busy}>
        <ModalOverlay />
        <ModalContent>
          <ModalHeader>テナントを完全に削除</ModalHeader>
          <ModalBody>
            <Stack spacing={4}>
              <Box>
                このテナントの職員・トップの追加項目・学習者・提出されたバッジを、すべて消します。元に戻せません。キー（{tenant.key}
                ）は、あとで別のテナントにも使えなくなります。
              </Box>
              <FormControl>
                <FormLabel>確かめのため、キーを入力してください</FormLabel>
                <Input value={confirmKey} onChange={(e) => setConfirmKey(e.target.value)} />
              </FormControl>
              {purgeError && (
                <Alert status="error">
                  <AlertIcon />
                  {purgeError}
                </Alert>
              )}
            </Stack>
          </ModalBody>
          <ModalFooter gap={3}>
            <Button variant={"ghost"} onClick={purgeDialog.onClose} isDisabled={busy}>
              やめる
            </Button>
            <Button colorScheme={"red"} onClick={purge} isDisabled={confirmKey !== tenant.key} isLoading={busy}>
              完全に削除する
            </Button>
          </ModalFooter>
        </ModalContent>
      </Modal>
    </Stack>
  );
};

// システム管理者だけが開ける
export const getServerSideProps: GetServerSideProps<AdminPageProps> = requireSystemAdminPage;

export default EditTenant;
