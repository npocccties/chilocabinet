import { ExternalLinkIcon } from "@chakra-ui/icons";
import { Box, Flex, Link, Spacer } from "@chakra-ui/react";
import NextLink from "next/link";
import React from "react";

import { tenantPageUrl } from "@/components/TenantContext";
import { AppHeader, useAppState_Page } from "@/share/store/appState/main";

import type { PageLoginUser, PageTenant } from "@/lib/auth";

type Props = {
  onOpen: () => void;
  loginUser?: PageLoginUser;
  // テナントの画面のときだけ渡す
  tenant?: PageTenant;
  tenantCount?: number;
  isSystemAdmin?: boolean;
};

export const Header: React.FC<Props> = ({ loginUser, tenant, tenantCount = 0, isSystemAdmin = false }) => {

  const [appStatePage] = useAppState_Page();

  const StyleColor = {
    headerBackGround: "basic.black",
  }

  const StyleHeaderSelectorOn = {
    marginRight: "20px",
    marginLeft: "20px",
    fontFamily: 'Meiryo',
    fontSize: "16px",
    fontWeight: "bold",
    textAlign: "center",
  } as const; 

  const StyleHeaderSelectorOff = {
    marginRight: "20px",
    marginLeft: "20px",
    fontFamily: 'Meiryo',
    fontSize: "16px",
    fontWeight: "bold",
    textAlign: "center",
  } as const;

  // 画面の項目。今いる画面は色を変えて、リンクにしない。通信中（lock）は、押せない見た目にする
  const menuItem = (label: string, header: string, href: string) => {
    if (appStatePage.header == header) {
      return (
        <Box style={StyleHeaderSelectorOn} color={"primary.500"}>
          {label}
        </Box>
      );
    }
    if (appStatePage.lock) {
      return (
        <Box style={StyleHeaderSelectorOff} color={"gray.500"} aria-disabled="true">
          {label}
        </Box>
      );
    }
    return (
      <Box style={StyleHeaderSelectorOff}>
        <Link as={NextLink} href={href}>
          {label}
        </Link>
      </Box>
    );
  };

  return (
    <Box as="header" position={"fixed"} w={"100%"} zIndex={1000}>
      <Flex
        h={"48px"}
        alignItems={"center"}
        justifyContent={"space-between"}
        backgroundColor={StyleColor.headerBackGround}
        color={"basic.white"}
        p={{base: 4}}
      >
        {tenant ? (
          <>
            {menuItem("CHiLO-Cabinet", AppHeader.TopPage, tenantPageUrl(tenant))}
            <Box fontSize={"14px"}>{tenant.name}</Box>
          </>
        ) : (
          <Box style={StyleHeaderSelectorOn} color={"primary.500"}>
            CHiLO-Cabinet
          </Box>
        )}
        <Spacer />
        {tenant && menuItem("学習者の設定", AppHeader.UserList, tenantPageUrl(tenant, "learners"))}
        {tenant && menuItem("バッジ提出状況の確認", AppHeader.BadgeList, tenantPageUrl(tenant, "badges"))}
        <Box style={StyleHeaderSelectorOff}>
          <Link href={process.env.NEXT_PUBLIC_HELP_LINK} isExternal>
            ヘルプ<ExternalLinkIcon/>
          </Link>
        </Box>
        {tenant && tenantCount > 1 && (
          // テナントを選ぶ画面へ。通信中は押せない見た目にする
          appStatePage.lock ? (
            <Box style={StyleHeaderSelectorOff} color={"gray.500"} aria-disabled="true">
              テナントを切り替える
            </Box>
          ) : (
            <Box style={StyleHeaderSelectorOff}>
              <Link as={NextLink} href="/">テナントを切り替える</Link>
            </Box>
          )
        )}
        {isSystemAdmin && (
          // システム管理者の画面へ。通信中は押せない見た目にする
          appStatePage.lock ? (
            <Box style={StyleHeaderSelectorOff} color={"gray.500"} aria-disabled="true">
              管理画面へ
            </Box>
          ) : (
            <Box style={StyleHeaderSelectorOff}>
              <Link as={NextLink} href="/admin">管理画面へ</Link>
            </Box>
          )
        )}
        {loginUser && (
          <Box style={StyleHeaderSelectorOff}>
            {loginUser.displayName && <Box as="span" mr={3}>{loginUser.displayName}</Box>}
            {/* ログアウトは画面を移るので、Next.js の画面内の移動ではなく、ふつうのリンクにする */}
            <Link href="/logout">ログアウト</Link>
          </Box>
        )}
      </Flex>
    </Box>
  );
}
