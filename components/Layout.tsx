import { Flex, Box, Container, Stack, useDisclosure } from "@chakra-ui/react";
import React from "react";

import { Header } from "./Header";

import type { PageLoginUser } from "@/lib/auth";

export interface LayoutProps {
  children: React.ReactNode;
  maxW?: string;
  textAlign?: "center";
  align?: string;
  loginUser?: PageLoginUser;
}

export const Layout: React.FC<LayoutProps> = ({ children, maxW, textAlign, align, loginUser }) => {
  const { onOpen: onOpen} = useDisclosure();
  return (
    <Flex minHeight={"100vh"} direction={"column"}>
      <Header onOpen={onOpen} loginUser={loginUser} />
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
