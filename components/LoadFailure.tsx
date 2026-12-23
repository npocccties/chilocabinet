import { Button, Flex } from "@chakra-ui/react";
import React from "react";

type Props = {
  // 何を読み込めなかったか（「一覧」など）
  target: string;
  // 失敗の理由（なければ出さない）
  reason?: string | null;
  onRetry: () => void;
};

/** 読み込みに失敗したときの表示。理由と、やり直すボタンを出す */
export const LoadFailure: React.FC<Props> = ({ target, reason, onRetry }) => (
  <Flex role="alert" direction={"column"} alignItems={"center"} gap={3} my={6} fontSize={"14px"} textAlign={"center"}>
    <span>
      {target}を読み込めませんでした
      {reason && (
        <>
          <br />
          {reason}
        </>
      )}
    </span>
    <Button size="sm" colorScheme={"gray"} onClick={onRetry}>
      もう一度読み込む
    </Button>
  </Flex>
);
