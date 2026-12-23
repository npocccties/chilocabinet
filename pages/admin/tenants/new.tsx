import { Alert, AlertIcon, Box, Button, Flex, FormControl, FormHelperText, FormLabel, Input, Stack } from "@chakra-ui/react";
import NextLink from "next/link";
import { useRouter } from "next/router";
import React, { useState } from "react";

import { adminApi } from "@/components/admin/adminApi";
import { AdminLayout } from "@/components/admin/AdminLayout";
import { errorMessageOf } from "@/components/apiError";
import { AdminPageProps, requireSystemAdminPage } from "@/lib/auth";

import type { GetServerSideProps, NextPage } from "next";

// テナントの追加（システム管理者）
const NewTenant: NextPage<AdminPageProps> = (props) => {
  const router = useRouter();
  const [key, setKey] = useState("");
  const [name, setName] = useState("");
  const [userlistTitle, setUserlistTitle] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const res = await adminApi.post<{ key: string }>("/api/admin/tenants", {
        tenant_key: key,
        tenant_name: name,
        userlist_title: userlistTitle,
      });
      await router.push(`/admin/tenants/${encodeURIComponent(res.data.key)}`);
    } catch (err) {
      setError(errorMessageOf(err));
      setSaving(false);
    }
  };

  return (
    <AdminLayout {...props}>
      <Box fontWeight={"bold"} fontSize={"22px"}>
        テナントを追加
      </Box>
      <form onSubmit={submit}>
        <Stack spacing={6} maxW={"560px"}>
          <FormControl isRequired>
            <FormLabel>キー</FormLabel>
            <Input value={key} onChange={(e) => setKey(e.target.value)} maxLength={32} />
            <FormHelperText>
              URL に入ります（/t/キー）。英小文字・数字・ハイフンの 3〜32 文字で、先頭は英小文字。あとから変えられません。
            </FormHelperText>
          </FormControl>
          <FormControl isRequired>
            <FormLabel>テナント名</FormLabel>
            <Input value={name} onChange={(e) => setName(e.target.value)} maxLength={256} />
          </FormControl>
          <FormControl>
            <FormLabel>学習者一覧のタイトル</FormLabel>
            <Input value={userlistTitle} onChange={(e) => setUserlistTitle(e.target.value)} maxLength={256} />
            <FormHelperText>「学習者の設定」の画面の見出しの前に付けます。空なら付けません。</FormHelperText>
          </FormControl>
          {error && (
            <Alert status="error">
              <AlertIcon />
              {error}
            </Alert>
          )}
          <Flex gap={4}>
            <Button type="submit" colorScheme={"primary"} isLoading={saving}>
              追加する
            </Button>
            <Button as={NextLink} href="/admin" variant={"ghost"}>
              テナントの一覧に戻る
            </Button>
          </Flex>
        </Stack>
      </form>
    </AdminLayout>
  );
};

// システム管理者だけが開ける
export const getServerSideProps: GetServerSideProps<AdminPageProps> = requireSystemAdminPage;

export default NewTenant;
