import { Alert, AlertIcon, Badge, Box, Button, Flex, Link, Spinner, Table, Tbody, Td, Th, Thead, Tr } from "@chakra-ui/react";
import NextLink from "next/link";
import React, { useEffect, useState } from "react";

import { adminApi, errorMessageOf } from "@/components/admin/adminApi";
import { AdminLayout } from "@/components/admin/AdminLayout";
import { AdminPageProps, requireSystemAdminPage } from "@/lib/auth";

import type { AdminTenantSummary } from "@/lib/adminDb";
import type { GetServerSideProps, NextPage } from "next";

// テナントの一覧（システム管理者）
const AdminTop: NextPage<AdminPageProps> = (props) => {
  const [tenants, setTenants] = useState<AdminTenantSummary[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    adminApi
      .get<{ tenants: AdminTenantSummary[] }>("/api/admin/tenants")
      .then((res) => active && setTenants(res.data.tenants))
      .catch((err) => active && setError(errorMessageOf(err)));
    return () => {
      active = false;
    };
  }, []);

  return (
    <AdminLayout {...props}>
      <Flex alignItems={"center"}>
        <Box fontWeight={"bold"} fontSize={"22px"}>
          テナントの一覧
        </Box>
        <Button as={NextLink} href="/admin/tenants/new" ml={"auto"} colorScheme={"primary"}>
          テナントを追加
        </Button>
      </Flex>
      {error && (
        <Alert status="error">
          <AlertIcon />
          {error}
        </Alert>
      )}
      {!error && tenants === null && <Spinner />}
      {tenants !== null && tenants.length === 0 && <Box>まだテナントはありません。</Box>}
      {tenants !== null && tenants.length > 0 && (
        <Table size={"sm"}>
          <Thead>
            <Tr>
              <Th>テナント名</Th>
              <Th>キー</Th>
              <Th>状態</Th>
              <Th isNumeric>職員の数</Th>
              <Th isNumeric>追加項目の数</Th>
            </Tr>
          </Thead>
          <Tbody>
            {tenants.map((tenant) => (
              <Tr key={tenant.key}>
                <Td>
                  <Link as={NextLink} href={`/admin/tenants/${encodeURIComponent(tenant.key)}`} color={"primary.700"}>
                    {tenant.name}
                  </Link>
                </Td>
                <Td>{tenant.key}</Td>
                <Td>{tenant.status === "active" ? <Badge colorScheme={"green"}>使う</Badge> : <Badge>使わない</Badge>}</Td>
                <Td isNumeric>{tenant.staffCount}</Td>
                <Td isNumeric>{tenant.linkCount}</Td>
              </Tr>
            ))}
          </Tbody>
        </Table>
      )}
    </AdminLayout>
  );
};

// システム管理者だけが開ける
export const getServerSideProps: GetServerSideProps<AdminPageProps> = requireSystemAdminPage;

export default AdminTop;
