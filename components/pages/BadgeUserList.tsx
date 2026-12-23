import { Link, Flex, Box, Button, Spinner } from "@chakra-ui/react";
import axios from "axios";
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
  useAppState_BadgeUserList,
  useAppState_Dialog,
} from "@/share/store/appState/main";
import { isCurrentRoute } from "@/share/store/appState/route";

import { CsvExportFormData } from "../Data";

//<---- バッジ提出者一覧画面コンポーネント ---->

export const BadgeUserList = () => {

  const [statePageOrg, setStatePage] = useAppState_Page();
  const [badgeUserListOrg, setBadgeUserList] = useAppState_BadgeUserList();
  const [stateDialogOrg, setStateDialog] = useAppState_Dialog();
  const [resultDialog, setResultDialog] = useState(null);
  const router = useRouter();
  const tenant = useTenant();

  let statePage = statePageOrg;
  let badgeUserList = badgeUserListOrg;
  let stateDialog = stateDialogOrg;

  let startComm = false;
  let startCommCsv = false;
  let csvExportFormData: CsvExportFormData = null;

  //<---- 画面遷移時の処理 ---->

  if( (statePage.page == AppPage.BadgeUserList) && 
      (statePage.event == AppEvent.OpenPage)
  ){
    startComm = true;
    statePage = {...statePage, event: AppEvent.CommGetBadgeUserList, lock: true};
    badgeUserList = { success: false, connecting: true, list: null, listNotApp: null, badgeName: null };
  }

  //<---- ダイアログCLOSE時の処理 ---->

  if(statePage.page == AppPage.BadgeUserList && statePage.lock == false && resultDialog != null) {
    if(resultDialog.type == 3 && resultDialog.yesno === true && resultDialog.formData != null) {
      startCommCsv = true;
      csvExportFormData = resultDialog.formData;
      statePage = {...statePage, event: AppEvent.CommExportCsv, lock: true};
    }
  }

  //<---- 能力バッジ別提出ユーザー一覧取得通信終了時の状態遷移 ---->

  if( (statePage.page == AppPage.BadgeUserList) &&
      (startComm == false) &&
      (statePage.event == AppEvent.CommGetBadgeUserList) &&
      (badgeUserList.connecting == false)
  ){
    statePage = {...statePage, event: null, lock: false};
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
    if(badgeUserList != badgeUserListOrg) {
      setBadgeUserList(badgeUserList);
    }
    if(statePage != statePageOrg){
      setStatePage(statePage);
    }

    //<-- バッジ別提出ユーザー取得 -->

    if(startComm == true) {
      const headerdata = {
        headers: {
          Accept: "application/json",
        },
        timeout: LOAD_TIMEOUT_MS,
      }

      // statePage.param は、URL のバッジの短い名前
      axios.get<any>(tenantApiUrl(tenant, `badges/${encodeURIComponent(statePage.param)}`), headerdata)
      .then((resp) => { 
        if (!isCurrentRoute(requestRoute)) return; // 別の画面・別のテナントへ移ったあとの応答は書かない
        let update = {
          list: null,
          listNotApp: null,
          badgeName: null,
          badgeClassId: null,
          connecting: false,
          success: false,
        };

        if(resp.data != null && resp.data.badgeName && resp.data.list != null && resp.data.listNotApp) {
          update = {
            list: resp.data.list,
            listNotApp: resp.data.listNotApp,
            badgeName: resp.data.badgeName,
            badgeClassId: resp.data.badgeClassId,
            connecting: false,
            success: true,
          };
        }
        else {
          console.log("ERROR: コンポーネント(BadgeUserList) サーバデータ取得エラー(バッジ提出者一覧情報) データ欠損");
          console.log(resp.data.msg);
        }

        setBadgeUserList(update);
      })
      .catch((err) => {
        if (!isCurrentRoute(requestRoute)) return; // 別の画面・別のテナントへ移ったあとの応答は書かない
        console.log("ERROR: コンポーネント(BadgeUserList) サーバデータ取得エラー(能力バッジ提出者一覧情報)");
        console.log(err.response == null ? err : err.response.data); 

        let update = {
          list: null,
          listNotApp: null,
          badgeName: null,
          connecting: false,
          success: false,
          // 一覧を開いたあとに消されたバッジ（404）は、やり直しても見つからない
          error: err.response?.status === 404 ? "このバッジの提出が見つかりません。削除された可能性があります" : errorMessageOf(err),
        };
        
        setStatePage({...statePage, event: null, lock: false});
        setBadgeUserList(update);
      });
    }

    //<-- バッジ提出者一覧取得(CSV出力用) -->

    if(startCommCsv == true) {
      const formdata = {
        badge_keys: [ statePage.param ],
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
          setStatePage({...statePage, event: AppEvent.OpenPage, lock: true});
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

  //<-- 画面表示するテーブルデータ作成 -->

  //登録ユーザー
  const tableData = useMemo(() => {
      if(badgeUserList.list == null) {
        return null;
      }
      else {
        return badgeUserList.list.map(o => {
          return {
            id: o.userID,
            name: o.userName,
            mail: o.userEMail,
            submittedAt: o.submittedAt == null ? null : o.submittedAt,
            submittedDate: o.submittedAt == null ? null : o.submittedAt.split('T')[0].replaceAll('-', '/'),
            downloadedAt: o.downloadedAt == null ? null : o.downloadedAt,
            downloadedDate: o.downloadedAt == null ? null : o.downloadedAt.split('T')[0].replaceAll('-', '/'),
            downloaded: o.downloadedAt == null ? '未' : '-',
          };
        });
      }
    },
    [badgeUserList.list]
  );

  //未登録ユーザー 
  const tableDataNotApp = useMemo(() => {
      if(badgeUserList.listNotApp == null) {
        return null;
      }
      else {
        return badgeUserList.listNotApp.map(o => {
          return {
            id: o.userID,
            submittedAt: o.submittedAt == null ? null : o.submittedAt,
            submittedDate: o.submittedAt == null ? null : o.submittedAt.split('T')[0].replaceAll('-', '/'),
            mail: o.userEMail,
          };
        });
      }
    },
    [badgeUserList.listNotApp]
  );

  // <---- ハンドラCSVダウンロードボタン押下 ---->

  const onClickDownloadCsv = () => {
    if(statePage.page == AppPage.BadgeUserList && statePage.lock == false) {
      setStateDialog({...stateDialog, type: 3, setResult: setResultDialog, title: null, msg: null});
      setStatePage({...statePage, event: AppEvent.ShowDialog, lock: true});
    }
  }

  // <---- 画面表示条件 ---->

  let useSpinner = false;
  let showLoadFailure = false;
  let messageTxt = null;
  let showTable = false;
  let showTableNotApp = false;
  let showBackButton = false;
  let showTableNotAppButton = false;
  let service = "";

  if(badgeUserList.badgeClassId != null) {
    let m = badgeUserList.badgeClassId.match(/^https?:\/\/([^/]+)(\/.*)?$/);
    if(m != null && m[1] != null) {
      service = m[1];
    }
  }

  if ( statePage.page != AppPage.BadgeUserList && statePage.page != AppPage.BadgeUserListNotApp ) {
    return ( <></> );
  }

  if( startComm || badgeUserList.connecting == true || statePage.event == AppEvent.CommExportCsv) {
    useSpinner = true;
  }

  else if( badgeUserList.success == false || tableData == null ) {
    showLoadFailure = true;
    showBackButton = true;
  }

  else if(statePage.page == AppPage.BadgeUserListNotApp &&
    tableDataNotApp != null &&
    tableDataNotApp.length > 0
  ){
    showTableNotApp = true;
  }

  else if(tableData.length == 0) {
    messageTxt = "学習者として登録された人からの提出はありません";
    showBackButton = true;
    if(tableDataNotApp != null && tableDataNotApp.length > 0) {
      showTableNotAppButton = true;
    }
  }

  else {
    showTable = true;
    showBackButton = true;
    if(tableDataNotApp != null && tableDataNotApp.length > 0) {
      showTableNotAppButton = true;
    }
  }

  // 読み込みに失敗したあとの「もう一度読み込む」。画面を開いたときと同じ読み込みをやり直す
  const onClickRetry = () => {
    setStatePage({...statePage, event: AppEvent.OpenPage, lock: true});
  }

  // <---- 画面表示 ---->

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

      <Flex
        direction={"column"}
        alignItems={"left"}
        textAlign={"left"}
      >
        <Box fontSize={"14px"}>
          { //サービス名表示
            service 
          }
        </Box>
        <Box fontWeight={"bold"} fontSize={"22px"}>
          { //バッジ名表示
            badgeUserList.badgeName
          }
        </Box>
      </Flex>

        { //タイトル表示
          statePage.page != AppPage.BadgeUserList ? (<></> ) :
          <Box fontWeight={"bold"} fontSize={"22px"}>
            {"提出者一覧"}
          </Box>
        }

        { //通信中スピナ表示
          useSpinner == false ? (<></>) :
          <Spinner thickness='4px' speed='0.65s' emptyColor='gray.200' color='blue.500' size='xl' />
        }

        { //未登録emailのバッジが提出済みの場合の画面遷移ボタン表示 
          showTableNotAppButton == false ? (<></>) : (
          <Flex direction={"row"} alignItems={"center"} justifyContent={"center"} wrap={"wrap"} gap={"4px 12pt"}>
            <Box color={"primary.700"} textDecoration={"underline"}>
              <Link _hover={{fontWeight: "bold"}} onClick={() => setStatePage({...statePage, page: AppPage.BadgeUserListNotApp})}>
                ※提出済みバッジ内に、学習者として登録されていないIDがあります 
              </Link>
            </Box>
            <Button colorScheme={"gray"} size={"sm"} 
              onClick={() => setStatePage({...statePage, page: AppPage.BadgeUserListNotApp})} 
            >
              確認する 
            </Button>
          </Flex>
        )}

        { //戻るボタン CSVダウンロード表示
          (showBackButton == false) ? (<></>) : (
          <Flex direction={"row"} alignItems={"center"} justifyContent={"center"} wrap={"wrap"} gap={"12px 24pt"}>
            <Button colorScheme={"gray"} fontSize={"14px"}
              onClick={() => router.push(tenantPageUrl(tenant, "badges"))}
            >
             バッジ提出状況の確認に戻る
            </Button>
            { showTable == false ? <></> :
              <>
                <Box></Box>
                <Button backgroundColor={"primary.700"} fontSize={"14px"} onClick={onClickDownloadCsv}>
                  CSVダウンロード
                </Button>
              </>
            }
          </Flex>
        )}

        { //戻るボタン表示(バッジ未登録者表示画面の場合)

          showTableNotApp == false ? (<></>) : (
          <Flex direction={"row"} alignItems={"center"} justifyContent={"center"} wrap={"wrap"} gap={"12px 24pt"}>
            <Box>
              バッジが提出されていますが、学習者として登録されていないIDです
            </Box>
            <Button colorScheme={"gray"} fontSize={"14px"}
              onClick={() => setStatePage({...statePage, page: AppPage.BadgeUserList})}
            >
              提出者一覧に戻る
            </Button>
          </Flex>
        )}

        { showLoadFailure && <LoadFailure target="提出者" reason={badgeUserList.error} onRetry={onClickRetry} /> }

        { //メッセージ表示（データがありませんなど）
          messageTxt == null ? (<></>) : (
          <Box m={[10,100]} fontWeight={"bold"} fontSize={"16px"}>
            {messageTxt}
          </Box>
        )}

        { (showTable == false) ? (<></>) : (
          <DataTable
            columns={[
              { minSize: 160, header: 'ID', accessorKey: 'id' },
              { minSize: 160, header: '提出者名', accessorKey: 'name' },
              { minSize: 120, size: 120, header: '提出日', accessorKey: 'submittedDate' },
              { minSize: 180, header: 'CSVファイル未出力', accessorKey: 'downloaded', enableGlobalFilter: false, enableColumnFilter: false, enableFilterMatchHighlighting : false },
            ]}
            data={tableData == null ? [] : tableData}
            enableGlobalFilterModes
          />
        )}

        { (showTableNotApp == false) ? (<></>) : (
          <DataTable
            columns={[
              { minSize: 200, header: 'ID', accessorKey: 'id' },
              { minSize: 120, size: 120, header: '提出日', accessorKey: 'submittedDate' },
            ]}
            data={tableDataNotApp == null ? [] : tableDataNotApp}
            enableGlobalFilterModes
          />
        )}

      </Flex>
    </>
  );
}
