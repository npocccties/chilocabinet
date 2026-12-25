import { Box, Button, Flex } from "@chakra-ui/react";
import NextLink from "next/link";
import React from "react";

import { Layout } from "@/components/Layout";
import { SelectTenantPageProps, selectTenantPage } from "@/lib/auth";

import type { GetServerSideProps, NextPage } from "next";

// テナントを選ぶ画面（職員として見られるテナントが 2 つ以上のときだけ出す）
const SelectTenant: NextPage<SelectTenantPageProps> = ({ loginUser, tenants, isSystemAdmin }) => {
  return (
    <Layout maxW="container.xl" loginUser={loginUser} isSystemAdmin={isSystemAdmin}>
      <Flex direction={"column"} alignItems={"center"} gap={"24px"}>
        <Box fontWeight={"bold"} fontSize={"22px"}>
          テナントを選んでください
        </Box>
        {tenants.map((tenant) => (
          <Button key={tenant.key} as={NextLink} href={`/t/${encodeURIComponent(tenant.key)}`} width={"400px"} maxWidth={"100%"} minHeight={10} height={"auto"} paddingY={2} whiteSpace={"normal"} overflowWrap={"anywhere"} colorScheme={"gray"}>
            {tenant.name}
          </Button>
        ))}
      </Flex>
    </Layout>
  );
};

// テナントが 1 つならそのトップへ、0 ならシステム管理者の画面か「使う権限がない」画面へ送る
export const getServerSideProps: GetServerSideProps<SelectTenantPageProps> = selectTenantPage;

export default SelectTenant;
