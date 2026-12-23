import { Flex, Box, Button, Spinner } from "@chakra-ui/react";
import axios from "axios";
import { type MRT_RowSelectionState } from 'material-react-table';
import { useRouter } from "next/router";
import React, { useState, useEffect, useMemo } from "react";

import { LOAD_TIMEOUT_MS, errorMessageOf, writeFailureOf } from "@/components/apiError";
import { DataTable } from "@/components/DataTable";
import { LoadFailure } from "@/components/LoadFailure";
import { saveSubmitterCsv } from "@/components/submitterCsv";
import { tenantApiUrl, tenantPageUrl, useTenant } from "@/components/TenantContext";
import {
  AppPage,
  AppEvent,
  useAppState_Page,
  useAppState_BadgeList,
  useAppState_Dialog,
} from "@/share/store/appState/main";
import { isCurrentRoute } from "@/share/store/appState/route";

import { CsvExportFormData } from "../Data";

//<---- 能力バッジ一覧表示コンポーネント ---->

export const BadgeList = () => {

  const [statePageOrg, setStatePage] = useAppState_Page();
  const [badgeListOrg, setBadgeList] = useAppState_BadgeList();
  const [stateDialogOrg, setStateDialog] = useAppState_Dialog();
  const [resultDialog, setResultDialog] = useState(null);
  const [rowSelection, setRowSelection] = useState<MRT_RowSelectionState>({});
  const router = useRouter();
  const tenant = useTenant();

  let stateDialog = stateDialogOrg;
  let badgeList = badgeListOrg;
  let statePage = statePageOrg;

  let startComm = false;
  let startCommCsv = false;
  let startClear = false;
  let csvExportFormData: CsvExportFormData = null;

  //<---- 画面遷移時の処理 ---->

  if(statePage.page == AppPage.BadgeList && statePage.event == AppEvent.OpenPage) {
    startComm = true;
    statePage = {...statePage, event: AppEvent.CommGetBadgeList, lock: true};
    badgeList = { success: false, connecting: true, list: null };
  }

  //<---- ダイアログCLOSE時の処理 ---->

  if(statePage.page == AppPage.BadgeList && statePage.lock == false && resultDialog != null) {
    if(resultDialog.type == 1 && resultDialog.yesno === true) {
      stateDialog = {...stateDialog, type: 2, setResult: setResultDialog, title: null, msg: null};
      statePage = {...statePage, event: AppEvent.ShowDialog, lock: true}; 
    }
    else if(resultDialog.type == 2 && resultDialog.yesno === true) {
      statePage = {...statePage, event: AppEvent.CommClearDB, lock: true};
      startClear = true;
    }
    else if(resultDialog.type == 3 && resultDialog.yesno === true && resultDialog.formData != null) {
      startCommCsv = true;
      csvExportFormData = resultDialog.formData;
      statePage = {...statePage, event: AppEvent.CommExportCsv, lock: true};
    }
  }

  //<---- 能力バッジ取得通信終了時の状態遷移 ---->

  if(statePage.page == AppPage.BadgeList && startComm == false) {
    if(statePage.event == AppEvent.CommGetBadgeList && badgeList.connecting == false) {
      statePage = {...statePage, event: null, lock: false};
    }
  }

  //<---- レンダリング後の状態遷移・通信処理の起動 ---->

  useEffect(() => {
    // 通信を頼んだときの画面の URL（応答が届いたときに、今も同じ画面かを確かめる）
    const requestRoute = statePage.route;

    if(resultDialog != null) {
      setResultDialog(null);
    }
    if(stateDialog != stateDialogOrg) {
      setStateDialog(stateDialog);
    }
    if(badgeList != badgeListOrg) {
      setBadgeList(badgeList);
    }
    if(statePage != statePageOrg){
      setStatePage(statePage);
    }

    //<---- バッジ一覧取得処理 ---->

    if(startComm == true) {
      axios.get<any>(tenantApiUrl(tenant, "badges"), { timeout: LOAD_TIMEOUT_MS })
      .then((resp) => { 
        if (!isCurrentRoute(requestRoute)) return; // 別の画面・別のテナントへ移ったあとの応答は書かない
        let update = {
          list: null,
          connecting: false,
          success: false,
        };

        if(resp.data != null && resp.data.list != null) {
          update = {
            list: resp.data.list,
            connecting: false,
            success: true,
          };
        }
        else {
          console.log("ERROR: コンポーネント(BadgeList) サーバデータ取得エラー(能力バッジ一覧情報)");
        }

        setBadgeList(update);
      })
      .catch((err) => {
        if (!isCurrentRoute(requestRoute)) return; // 別の画面・別のテナントへ移ったあとの応答は書かない
        console.log("ERROR: コンポーネント(BadgeList) サーバデータ取得エラー(能力バッジ一覧情報)");
        console.log(err.response == null ? err : err.response.data);

        let update = {
          list: null,
          connecting: false,
          success: false,
          error: errorMessageOf(err),
        };

        setBadgeList(update);
      });
    }

    //<---- DB全削除処理 ---->

    if(startClear == true) {
      // 消すテナントのキーを本文に入れて、API の側で URL のテナントと合うかを確かめる
      const headerdata = {
        headers: {
          Accept: "application/json",
        },
        data: { tenant_key: tenant.key },
      };

      axios.delete<any>(tenantApiUrl(tenant, "badges"), headerdata)
      .then(() => {
        if (!isCurrentRoute(requestRoute)) return; // 別の画面・別のテナントへ移ったあとの応答は書かない
        console.log("DBクリア成功");

        statePage = {...statePage, event: AppEvent.OpenPage, lock: true};
        setStatePage(statePage);
      })
      .catch((err) => {
        if (!isCurrentRoute(requestRoute)) return; // 別の画面・別のテナントへ移ったあとの応答は書かない
        console.log(err.response == null ? err : err.response.data);
        console.log("DBクリア失敗");

        setStateDialog({...stateDialog, type: 10, title: "エラー", msg: writeFailureOf("全て削除できませんでした", err)});
        setStatePage({...statePage, event: AppEvent.ShowDialog, lock: true});
      });
    }

    //<-- バッジ提出者一覧取得(CSV出力用) -->

    if(startCommCsv == true && Object.keys(rowSelection).length <= 0) {
      statePage = {...statePage, event: null, lock: false};
      setStatePage(statePage);
    }
    else if(startCommCsv == true) {

      // 選んだバッジを、URL に使う短い名前（badgeKey）で API に渡す
      const badge_keys = [];
      const keys = Object.keys(rowSelection);
   
      keys.forEach((key) => {
        try {
          const badgeKey = badgeList.list[key].badgeKey;
          if (badgeKey != null) {
            badge_keys.push(badgeKey);
          }
        }
        catch(e){
          //no act
        }
      });

      const formdata = {
        badge_keys: badge_keys,
      };

      const headerdata = {
        headers: {
          Accept: "application/json",
        },
      }

      //CSV出力データ取得
      axios.post<any>(tenantApiUrl(tenant, "badges/export"), formdata, headerdata)
      .then((resp) => {
        if(resp.data.exportData != null && resp.data.exportData.length > 0) {
          // サーバーではもう書き出した日時が付いているので、別の画面へ移っていても、ファイルは保存する
          const saved = saveSubmitterCsv(resp.data.exportData, csvExportFormData);
          if (!isCurrentRoute(requestRoute)) return; // 別の画面・別のテナントへ移ったあとの応答は書かない
          if (!saved) {
            setStateDialog({...stateDialog, type: 10, title: "エラー", msg: "CSVのファイルを保存できませんでした。もう一度ダウンロードしてください。"});
            setStatePage({...statePage, event: AppEvent.ShowDialog, lock: true});
            return;
          }
          setStatePage({...statePage, event: null, lock: false});
        }
        else {
          if (!isCurrentRoute(requestRoute)) return;
          setStateDialog({...stateDialog, type: 10, title: "確認", msg: "書き出せる提出がありませんでした。学習者として登録された人の提出だけを書き出します。"});
          setStatePage({...statePage, event: AppEvent.ShowDialog, lock: true});
        }
      })
      .catch((err) => {
        if (!isCurrentRoute(requestRoute)) return; // 別の画面・別のテナントへ移ったあとの応答は書かない
        console.log("ERROR: コンポーネント(BadgeUserList) サーバデータ取得エラー(能力バッジ提出者一覧(CSVエクスポート))");
        console.log(err.response == null ? err : err.response.data);
        setStateDialog({...stateDialog, type: 10, title: "エラー", msg: writeFailureOf("CSVを書き出せませんでした", err)});
        setStatePage({...statePage, event: AppEvent.ShowDialog, lock: true});
      });
    }
  });

  // <---- 表出力内容を作成 ---->

  const tableData = useMemo(() => {
      if(badgeList.list == null) {
        return null;
      }
      else {
        return badgeList.list.map(o => {
          let service = null;
          if(o.badgeClassId != null) {
            let m = o.badgeClassId.match(/^https?:\/\/([^/]+)(\/.*)?$/);
            if(m != null && m[1] != null) {
              service = m[1];
            }
            else {
              service = o.badgeClassId;
            }
          }

          return {
            name: o.badgeName,
            issuer: o.badgeIssuerName,
            count: ((o._count == null) ? null : o._count.userID),
            classid: o.badgeClassId,
            badgeKey: o.badgeKey,
            service: service, 
          };
        });
      }
    },
    [badgeList.list]
  );

  // <---- ハンドラ定義 提出者数セルクリック(バッジ別提出者一覧画面へ移動) ---->

  const onClick_moveBadgeUserList = (index) => {
    let badgeKey = null;
    try {
      badgeKey = tableData[index].badgeKey;
    }catch(exp) { //no act
    }

    if(badgeKey != null && statePage.page == AppPage.BadgeList && statePage.lock == false) {
      router.push(tenantPageUrl(tenant, `badges/${encodeURIComponent(badgeKey)}`));
    }
  }

  // <---- ハンドラ定義 DBクリアボタン押下 ---->

  const onClickClearDB = () => {
    if(statePage.page == AppPage.BadgeList && statePage.lock == false) {
      setStateDialog({...stateDialog, type: 1, title: null, msg: null, setResult: setResultDialog});
      setStatePage({...statePage, event: AppEvent.ShowDialog, lock: true});
    }
  }

  // <---- ハンドラCSVダウンロードボタン押下 ---->

  const onClickDownloadCsv = () => {
    if (rowSelection == null || Object.keys(rowSelection).length  === 0) {
      return;  //何も選択されていない場合は処理なし
    }
    else if(statePage.page == AppPage.BadgeList && statePage.lock == false) {
      setStateDialog({...stateDialog, type: 3, setResult: setResultDialog, title: null, msg: null});
      setStatePage({...statePage, event: AppEvent.ShowDialog, lock: true});
    }
  }

  //<---- 画面出力内容の設定 ---->

  // 学習者だけが登録されていることもあるので、「全て削除」は、バッジが 0 件でも出す
  let showActions = (tableData != null);
  let showTable = (tableData != null && tableData.length > 0);
  let messageTxt = null;
  let useSpinner = false;
  let showLoadFailure = false;
  let downloadButtonDisable = true;

  if ( statePage.page != AppPage.BadgeList) {
    return ( <></> );
  }

  if( startComm || badgeList.connecting == true || statePage.event == AppEvent.CommClearDB || statePage.event == AppEvent.CommExportCsv)  {
    useSpinner = true;
  }

  else if( badgeList.success == false || tableData == null ) {
    showLoadFailure = true;
  }

  else if(tableData.length == 0) {
    messageTxt = "まだ提出されたバッジはありません";
  }

  else if(rowSelection != null && Object.keys(rowSelection).length > 0) {
    downloadButtonDisable = false;
  }

  // 読み込みに失敗したあとの「もう一度読み込む」。画面を開いたときと同じ読み込みをやり直す
  const onClickRetry = () => {
    setStatePage({...statePage, event: AppEvent.OpenPage, lock: true});
  }

  //<---- 画面出力 ---->

  return (
    <>
      <Flex
        direction={"column"}
        alignItems={"center"}
        justifyContent={"space-between"}
        fontSize={"14px"}
        gap={"12px"}
        textAlign={"center"}
      >
        <Box fontWeight={"bold"} fontSize={"22px"}>
          バッジ提出状況の確認
        </Box>
        { messageTxt == null ? (<></>) : (
          <Box m={[10,100]} fontWeight={"bold"} fontSize={"16px"}>
            {messageTxt}
          </Box>
        )}
        { showLoadFailure && <LoadFailure target="提出されたバッジ" reason={badgeList.error} onRetry={onClickRetry} /> }
        { useSpinner == false ? (<></>) :
          <Spinner m={[10,100]} thickness='4px' speed='0.65s' emptyColor='gray.200' color='blue.500' size='xl' />
        }
        { showActions == false ? (<></>) : (
          <Flex direction={"row"} alignItems={"center"} justifyContent={"center"} wrap={"wrap"} gap={"12px 48pt"}>
            <Flex direction={"column"} alignItems={"center"} gap={"4pt"} maxWidth={"240px"}>
              <Box>
                登録した学習者と提出されたバッジを、全て削除します
              </Box>
              <Button color={"white"} fontSize={"14px"} colorScheme={"red"} backgroundColor={"status.danger"}
                onClick={onClickClearDB}
              >
                全て削除
              </Button>
            </Flex>
            { showTable && <Flex direction={"column"} alignItems={"center"} gap={"4pt"} maxWidth={"240px"}>
              <Box>
                チェックした能力バッジの提出者一覧をダウンロードします 
              </Box>
              <Button fontSize={"14px"} backgroundColor={"primary.700"}
                isDisabled={downloadButtonDisable}
                onClick={onClickDownloadCsv} 
              >
                CSVダウンロード 
              </Button>
            </Flex> }
          </Flex>
        )}
        { (showTable == false) ? (<></>) : (
          <DataTable
            columns={[
              { minSize: 160, header: '能力バッジ名', accessorKey: 'name' },
              { minSize: 160, header: '発行者', accessorKey: 'issuer' },
              { minSize: 160, header: '学習サービス名', accessorKey: 'service' },
              { minSize: 120, size: 120, header: '提出者数', accessorKey: 'count' },
            ]}
            data={tableData == null ? [] : tableData}
            muiTableBodyCellProps={ (cell) => {
              return cell.column.id != 'count' ? {} :
              {
                onClick: () => {
                  onClick_moveBadgeUserList(cell.row.id);
                },
                sx: {
                  'textDecoration': 'underline',
                  'color': '#1D4ED8',
                  'cursor': 'pointer',
                  '&:hover': {
                    fontWeight: 'bold',
                  },
                },
              }
            }}
            enableFilters={false}
            enablePagination={false}
            enableRowSelection={(row) => row.original.count > 0}
            initialState={{density: 'comfortable'}}
            onRowSelectionChange={setRowSelection}
            state={{ rowSelection }}
          />
        )}
      </Flex>
    </>
  );
};
