import { Box, Container, Flex, Link, Spacer, Stack } from "@chakra-ui/react";
import NextLink from "next/link";
import React from "react";

import type { AdminPageProps } from "@/lib/auth";

type Props = AdminPageProps & {
  children: React.ReactNode;
};

/**
 * システム管理者の画面の共通の枠。上部のバーに「管理」の名前、テナントの一覧へのリンク、
 * 職員としても見られるテナントがあれば職員の画面へのリンク、ログインした人の名前とログアウトを出す。
 */
export const AdminLayout: React.FC<Props> = ({ loginUser, hasStaffTenants, children }) => (
  <Flex minHeight={"100vh"} direction={"column"}>
    <Box as="header" position={{ base: "static", lg: "sticky" }} top={0} w={"100%"} zIndex={1000}>
      <Flex minH={"48px"} alignItems={"center"} wrap={"wrap"} columnGap={{ base: 5, md: 10 }} rowGap={1} py={2} backgroundColor={"basic.black"} color={"basic.white"} px={4}>
        <Link as={NextLink} href="/admin" fontWeight={"bold"} fontSize={"16px"} color={"primary.500"}>
          CHiLO-Cabinet 管理
        </Link>
        <Spacer />
        {hasStaffTenants && (
          <Link as={NextLink} href="/" fontWeight={"bold"}>
            職員の画面へ
          </Link>
        )}
        <Box fontWeight={"bold"}>
          {loginUser.displayName && <Box as="span" mr={3}>{loginUser.displayName}</Box>}
          {/* ログアウトは画面を移るので、Next.js の画面内の移動ではなく、ふつうのリンクにする */}
          <Link href="/logout">ログアウト</Link>
        </Box>
      </Flex>
    </Box>
    <Box flex={1}>
      <Container maxW={"container.lg"}>
        <Stack spacing={8} py={8}>
          {children}
        </Stack>
      </Container>
    </Box>
  </Flex>
);
