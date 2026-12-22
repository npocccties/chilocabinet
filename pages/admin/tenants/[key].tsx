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
import NextLink from "next/link";
import { useRouter } from "next/router";
import React, { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";

import { adminApi, adminTenantUrl, errorMessageOf } from "@/components/admin/adminApi";
import { AdminLayout } from "@/components/admin/AdminLayout";
import { AdminPageProps, requireSystemAdminPage } from "@/lib/auth";

import type { AdminTenantDetail } from "@/lib/adminDb";
import type { GetServerSideProps, NextPage } from "next";

type Notice = { status: "success" | "error"; message: string } | null;

// 操作は済んだが、そのあとの読み直しに失敗したときは、そのことを添える
const withReloadError = (done: string, reloadError: string | null): Notice =>
  reloadError
    ? { status: "error", message: `${done}。ただし、最新の内容を読み直せませんでした（${reloadError}）。画面を読み込み直してください` }
    : { status: "success", message: done };

const NoticeBox: React.FC<{ notice: Notice }> = ({ notice }) =>
  notice ? (
    <Alert status={notice.status}>
      <AlertIcon />
      {notice.message}
    </Alert>
  ) : null;

// テナントの編集（システム管理者）：基本の情報、提出先の URL、職員、使う／使わない、完全に削除
const EditTenant: NextPage<AdminPageProps> = (props) => {
  const router = useRouter();
  const tenantKey = typeof router.query.key === "string" ? router.query.key : "";

  // 読んだ結果は、どのキーのものかと一緒に持つ（URL のキーが変わったら、前のテナントの内容を出さない）
  const [loaded, setLoaded] = useState<{ key: string; tenant: AdminTenantDetail | null; error: string | null } | null>(null);

  const fetchTenant = useCallback(
    () =>
      adminApi
        .get<{ tenant: AdminTenantDetail }>(adminTenantUrl(tenantKey))
        .then((res) => ({ key: tenantKey, tenant: res.data.tenant, error: null }))
        .catch((err) => ({ key: tenantKey, tenant: null, error: errorMessageOf(err) })),
    [tenantKey],
  );

  // 保存や職員の追加のあとに読み直す。読み直しに失敗したときは、今の内容を残して、誤りを返す（画面全体を誤りにしない）
  // 読み直しが重なったときは、最後に頼んだものの応答だけを使う（あとから届いた古い応答で上書きしない）
  const loadSeq = useRef(0);
  const load = useCallback(async (): Promise<string | null> => {
    const seq = ++loadSeq.current;
    const result = await fetchTenant();
    if (result.error) {
      return result.error;
    }
    if (seq === loadSeq.current) {
      setLoaded(result);
    }
    return null;
  }, [fetchTenant]);

  useEffect(() => {
    if (!tenantKey) {
      return;
    }
    let active = true;
    fetchTenant().then((result) => active && setLoaded(result));
    return () => {
      active = false;
    };
  }, [tenantKey, fetchTenant]);

  const current = loaded?.key === tenantKey ? loaded : null;
  const tenant = current?.tenant ?? null;
  const loadError = current?.error ?? null;

  return (
    <AdminLayout {...props}>
      <Flex alignItems={"center"} gap={4}>
        <Box fontWeight={"bold"} fontSize={"22px"}>
          {tenant ? tenant.name : "テナントの編集"}
        </Box>
        {tenant && (tenant.status === "active" ? <Badge colorScheme={"green"}>使う</Badge> : <Badge>使わない</Badge>)}
        <Button as={NextLink} href="/admin" variant={"ghost"} ml={"auto"}>
          テナントの一覧に戻る
        </Button>
      </Flex>
      {loadError && (
        <Alert status="error">
          <AlertIcon />
          {loadError}
        </Alert>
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

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setSaving(true);
    setNotice(null);
    try {
      await adminApi.put(adminTenantUrl(tenant.key), { tenant_name: name, userlist_title: userlistTitle });
      setNotice(withReloadError("保存しました", await onSaved()));
    } catch (err) {
      setNotice({ status: "error", message: errorMessageOf(err) });
      // ほかの管理者が先に変えたときなどに、古い内容のままにしない
      void onSaved();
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
          <Input value={name} onChange={(e) => setName(e.target.value)} maxLength={256} />
        </FormControl>
        <FormControl>
          <FormLabel>学習者一覧のタイトル</FormLabel>
          <Input value={userlistTitle} onChange={(e) => setUserlistTitle(e.target.value)} maxLength={256} />
          <FormHelperText>空なら、学習者一覧の見出しにタイトルを付けません。</FormHelperText>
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
      <Flex alignItems={"center"} gap={4}>
        <Code fontSize={"md"} px={2} py={1} userSelect={"all"}>
          {url}
        </Code>
        <Button size={"sm"} onClick={copy} isDisabled={!url}>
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
      setPurgeError(errorMessageOf(err));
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
