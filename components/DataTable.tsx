import { Box } from "@chakra-ui/react";
import { ThemeProvider, createTheme } from "@mui/material";
import { MaterialReactTable, type MRT_RowData, type MRT_TableOptions } from "material-react-table";
import { MRT_Localization_JA } from "material-react-table/locales/ja";
import React from "react";

// 書体は画面のほかの部分と同じにする
const muiTheme = createTheme({ typography: { fontFamily: "inherit" } });

/** 一覧の表。4 つの画面で共通の見た目・日本語の文言・狭い画面での横の送りを、ここにまとめる */
export const DataTable = <T extends MRT_RowData>(props: MRT_TableOptions<T>) => (
  // 狭い画面では、表だけを横に送る（画面全体は横に送らせない）
  <Box w={"100%"} maxW={"container.lg"}>
    <ThemeProvider theme={muiTheme}>
      <MaterialReactTable
        globalFilterFn="contains"
        enableDensityToggle={false}
        enableFullScreenToggle={false}
        enableColumnFilters={false}
        enableHiding={false}
        initialState={{ density: "comfortable", showGlobalFilter: true }}
        localization={{ ...MRT_Localization_JA, rowsPerPage: "ページ表示数" }}
        muiPaginationProps={{
          rowsPerPageOptions: [10, 25, 50, 100].map((value) => ({ label: `${value}件`, value })),
        }}
        muiSearchTextFieldProps={{
          placeholder: "検索",
          size: "small",
          sx: { minWidth: "min(300px, 100%)" },
          variant: "outlined",
        }}
        muiTableBodyProps={{ sx: { "& tr:nth-of-type(odd) > td": { backgroundColor: "#f3f4f6" } } }}
        muiTableProps={{ sx: { tableLayout: "fixed" } }}
        {...props}
      />
    </ThemeProvider>
  </Box>
);
