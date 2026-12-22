import { ExternalLinkIcon } from "@chakra-ui/icons";
import { Box, Button, Flex } from "@chakra-ui/react";
import axios from "axios";
import NextLink from "next/link";
import React, { useEffect, useState } from "react";

import { tenantApiUrl, tenantPageUrl, useTenant } from "@/components/TenantContext";
import { AppPage, useAppState_Page } from "@/share/store/appState/main";

type TopLinkGroup = { heading: string; links: { label: string; url: string }[] };

// 長い名前（256 文字まで登録できる）は、折り返して全部見せる
const buttonStyle = {
  width: "400px",
  maxWidth: "100%",
  minHeight: "100px",
  height: "auto",
  paddingY: 4,
  fontSize: "32px",
  whiteSpace: "normal",
  overflowWrap: "anywhere",
  textAlign: "center",
  colorScheme: "gray",
} as const;

//<-- トップ画面コンポーネント -->

export const TopPage = () => {
  const [statePage] = useAppState_Page();
  const tenant = useTenant();

  if (statePage.page != AppPage.TopPage) {
    return <></>;
  }

  return (
    <Flex direction={"column"} alignItems={"center"} gap={"40px"}>
      <Box as="h1" fontWeight={"bold"} fontSize={"48px"} mt={10}>
        CHiLO-Cabinet
      </Box>
      <Button as={NextLink} href={tenantPageUrl(tenant, "learners")} {...buttonStyle}>
        学習者の設定
      </Button>
      <Button as={NextLink} href={tenantPageUrl(tenant, "badges")} {...buttonStyle}>
        バッジ提出状況の確認
      </Button>
      <TopLinks url={tenantApiUrl(tenant, "top-links")} />
    </Flex>
  );
};

// 追加項目（システム管理者がテナントごとに設定した、見出しとリンク）。なければ何も出さない
const TopLinks: React.FC<{ url: string }> = ({ url }) => {
  const [groups, setGroups] = useState<TopLinkGroup[]>([]);
  const [failed, setFailed] = useState(false);
  // 「もう一度読み込む」を押した回数（変わると読み直す）
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    axios
      .get<{ groups: TopLinkGroup[] }>(url, { signal: controller.signal })
      .then((resp) => {
        // 200 でも、途中の機器が別の本文を返すことがある。形が違えば、読み込みの失敗として扱う
        if (!Array.isArray(resp.data?.groups)) {
          throw new Error("top-links の応答の形が違います");
        }
        setGroups(resp.data.groups);
      })
      .catch(() => {
        // 別の画面へ移って取りやめたときは、何もしない
        if (!controller.signal.aborted) {
          setFailed(true);
        }
      });
    return () => controller.abort();
  }, [url, attempt]);

  if (failed) {
    return (
      <Flex role="alert" direction={"column"} alignItems={"center"} gap={3} fontSize={"14px"}>
        リンクを読み込めませんでした
        <Button
          size="sm"
          colorScheme={"gray"}
          onClick={() => {
            setFailed(false);
            setAttempt((n) => n + 1);
          }}
        >
          もう一度読み込む
        </Button>
      </Flex>
    );
  }

  return (
    <>
      {groups.map((group, i) => (
        <Flex key={i} as="section" direction={"column"} alignItems={"center"} gap={"24px"} maxWidth={"100%"}>
          <Box as="h2" fontWeight={"bold"} fontSize={"32px"} textAlign={"center"} overflowWrap={"anywhere"}>
            {group.heading}
          </Box>
          {group.links.map((link, j) => (
            <Button key={j} as="a" href={link.url} target="_blank" rel="noopener noreferrer" {...buttonStyle}>
              <span>
                {link.label}
                <ExternalLinkIcon ml={2} aria-label="新しいタブで開きます" />
              </span>
            </Button>
          ))}
        </Flex>
      ))}
    </>
  );
};
