import { Flex, Box, Button } from "@chakra-ui/react";
import { useRouter } from "next/router";

import { tenantPageUrl, useTenant } from "@/components/TenantContext";
import { AppPage, useAppState_Page } from "@/share/store/appState/main";

//<-- トップ画面コンポーネント -->

export const TopPage = () => {

  const [statePage] = useAppState_Page();
  const router = useRouter();
  const tenant = useTenant();

  //<---- 画面表示 ---->

  if (statePage.page != AppPage.TopPage) {
    return ( <></> );
  }

  return (
    <>
      <Flex
        direction={"column"}
        alignItems={"center"}
        justifyContent={"space-between"}
        fontSize={"12px"}
        gap={"12px"}
      >
        <Box fontWeight={"bold"} fontSize={"48px"} m={10}>
          バッジキャビネット 
        </Box>
        <Box m={10}>
          <Button width={400} height={100} fontSize={"32px"} colorScheme={"gray"} onClick={() => router.push(tenantPageUrl(tenant, "learners"))}>
            学習者一覧
          </Button>
        </Box>
        <Box m={10}>
          <Button width={400} height={100} fontSize={"32px"} colorScheme={"gray"} onClick={() => router.push(tenantPageUrl(tenant, "badges"))}>
            提出バッジ一覧
          </Button>
        </Box>
      </Flex>
    </>
  );
}
