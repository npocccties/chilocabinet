import { Box, Button, Flex } from "@chakra-ui/react";
import React from "react";

import { getLoginUser, loginRedirectUrl } from "@/lib/auth";

import type { GetServerSideProps, NextPage } from "next";

// ログインはしているが、CHiLO-Cabinet を使う権限がない人に出す画面
const Forbidden: NextPage = () => {
  return (
    <Flex minHeight={"100vh"} direction={"column"} alignItems={"center"} justifyContent={"center"} gap={8} p={6}>
      <Box fontWeight={"bold"} fontSize={{ base: "22px", md: "28px" }}>
        使う権限がありません
      </Box>
      {/* ログアウトは画面を移るので、ふつうのリンクにする */}
      <Button as="a" href="/logout" colorScheme={"gray"}>
        ログアウト
      </Button>
    </Flex>
  );
};

export const getServerSideProps: GetServerSideProps = async (context) => {
  // ログインしていなければ、ログインへ送る（権限の有無は問わない）
  const user = await getLoginUser(context.req);
  if (!user) {
    return { redirect: { destination: loginRedirectUrl(), permanent: false } };
  }
  return { props: {} };
};

export default Forbidden;
