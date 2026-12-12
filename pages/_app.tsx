import "../styles/globals.css";
import { ChakraProvider } from "@chakra-ui/react";
import { Provider } from "jotai";

import { theme } from "@/styles/chakraTheme";

import type { AppProps } from "next/app";


function MyApp({ Component, pageProps }: AppProps) {
  return (
    <ChakraProvider theme={theme}>
      {/* 画面の状態（jotai）は、ここでアプリごとに持つ（サーバーでの描画どうしで共有しない） */}
      <Provider>
        <Component {...pageProps} />
      </Provider>
    </ChakraProvider>
  );
}

export default MyApp;
