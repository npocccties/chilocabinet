import { Flex, Box, Container, Stack, useDisclosure } from "@chakra-ui/react";
import React from "react";

import { Header } from "./Header";

import type { PageLoginUser, PageTenant } from "@/lib/auth";

export interface LayoutProps {
  children: React.ReactNode;
  maxW?: string;
  textAlign?: "center";
  align?: string;
  loginUser?: PageLoginUser;
  // テナントの画面のときだけ渡す（上部のバーに、テナント名と、テナントの画面へのリンクを出す）
  tenant?: PageTenant;
  tenantCount?: number;
  // システム管理者なら、上部のバーにシステム管理者の画面へのリンクを出す
  isSystemAdmin?: boolean;
}

export const Layout: React.FC<LayoutProps> = ({ children, maxW, textAlign, align, loginUser, tenant, tenantCount, isSystemAdmin }) => {
  const { onOpen: onOpen} = useDisclosure();
  return (
    <Flex minHeight={"100vh"} direction={"column"}>
      <Header onOpen={onOpen} loginUser={loginUser} tenant={tenant} tenantCount={tenantCount} isSystemAdmin={isSystemAdmin} />
      <Box flex={1}>
        <Container maxW={maxW}>
          <Stack textAlign={textAlign} align={align} spacing={{ base: 8, md: 10 }} py={{ base: 20, md: 20 }}>
            {children}
          </Stack>
        </Container>
      </Box>
    </Flex>
  );
};
