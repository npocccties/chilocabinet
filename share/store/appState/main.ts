import { atom, useAtom } from "jotai";

export const AppPage = { 
  UserList:             "UserList",
  UserListNotApp:       "UserListNotApp",
  BadgeList:            "BadgeList",
  BadgeUserList:        "BadgeUserList",
  BadgeUserListNotApp:  "BadgeUserListiNotApp",
  TopPage:              "TopPage",
} as const;

export const AppHeader = {
  UserList:       "UserList",
  BadgeList:      "BadgeList",
  TopPage:        "TopPage",
} as const;

export const AppEvent = {
  OpenPage:             "OpenPage",
  CommGetUserList:      "CommGetUserList",
  OpenFileUserList:     "OpenFileUserList",
  CommUploadUserList:   "CommUploadUserList",
  CommGetBadgeList:     "CommGetBadgeList",
  CommGetBadgeUserList: "CommGetBadgeUserList",
  CommExportCsv:        "CommExportCsv",
  CommClearDB:          "CommClearDB",
  CommUploadCSV:        "CommUploadCSV",
  OpenUploadCSV:        "OpenFileUploadCSV",
  ShowDialog:           "ShowDialog",
} as const;




export type AppStateType_Page = {
  // 画面の状態をそろえた URL（テナントのキー・画面・値）。テナントの画面の枠（TenantPage）が使う
  route?: string | null,
  header: string | null,
  page: string | null,
  param: string | null,
  event: string | null,
  lock: boolean,
}

export type AppStateType_UserList = {
  connecting: boolean,
  success: boolean,
  // 読み込みに失敗した理由（画面に出す文）
  error?: string | null,
  list: {
    userName: string,
    userID: string,  
 }[] | null
};

export type AppStateType_UserListNotApp = {
  connecting: boolean,
  success: boolean,
  list: {
    userID: string,
    userEMail: string,
    submittedAt: string,
  }[] | null
};

export type AppStateType_UserListUpload = {
  connecting: boolean,
  success: boolean,
  msg: string | null,
  exp: string | null,
};

export type AppStateType_BadgeList = {
  connecting: boolean,
  success: boolean,
  error?: string | null,
  list: {
    badgeClassId: string,
    // URL と API で、提出されたバッジを指す短い名前
    badgeKey: string,
    badgeName: string,
    badgeIssuerName: string,
    _count: {
      userID: number,
    },
  }[] | null
};

export type AppStateType_BadgeUserList = {
  connecting: boolean,
  success: boolean,
  error?: string | null,
  badgeName: string,
  badgeClassId?: string | null,
  list: {
    userID: string,
    userName: string,
    userEMail: string,
    submittedAt: string,
    downloadedAt: string,
  }[] | null,
  listNotApp : {
    userID: string,
    userEMail: string,
    submittedAt: string,
  }[] | null
};

export type AppStateType_Dialog = {
  type: number,
  title: string | null,
  msg: string | null,
  setResult: any,
};




const AppState_Page = atom<AppStateType_Page>({
  header: AppHeader.TopPage,
  page: AppPage.TopPage, 
  param: null,
  event: null,
  lock: false,
});

const AppState_UserList = atom<AppStateType_UserList>({
  connecting: false,
  success: true,
  list: null,
});

const AppState_UserListNotApp = atom<AppStateType_UserListNotApp>({
  connecting: false,
  success: true,
  list: null,
});

const AppState_UserListUpload = atom<AppStateType_UserListUpload>({
  success: false,
  connecting: false,
  msg: null,
  exp: null,
});

const AppState_BadgeList = atom<AppStateType_BadgeList>({
  connecting: false,
  success: true,
  list: null,
});

const AppState_BadgeUserList = atom<AppStateType_BadgeUserList>({
  connecting: false,
  success: true,
  badgeName: null,
  list: null,
  listNotApp: null,
});

const AppState_Dialog = atom<AppStateType_Dialog>({
  type: 0,
  title: null,
  msg: null,
  setResult: null, 
});




export const useAppState_Page = () => {
  return useAtom(AppState_Page);
};

export const useAppState_UserList = () => {
  return useAtom(AppState_UserList);
};

export const useAppState_UserListNotApp = () => {
  return useAtom(AppState_UserListNotApp);
};

export const useAppState_UserListUpload = () => {
  return useAtom(AppState_UserListUpload);
};

export const useAppState_BadgeList = () => {
  return useAtom(AppState_BadgeList);
};

export const useAppState_BadgeUserList = () => {
  return useAtom(AppState_BadgeUserList);
};

export const useAppState_Dialog = () => {
  return useAtom(AppState_Dialog);
};


