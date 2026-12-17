import { AllCommunityModule, ModuleRegistry, themeQuartz, type ColDef, type ICellRendererParams } from "ag-grid-community";
import { AgGridReact } from "ag-grid-react";
import { useMemo } from "react";
import { useI18n } from "../../i18n";
import { flagText } from "../../lib/flags";
import { type EmployeeRow, statusOf } from "../../lib/types";
import type { AwardRules } from "@core/award.ts";
import { matches } from "./Dashboard";

ModuleRegistry.registerModules([AllCommunityModule]);

export type Filter = "all" | "follow" | "pending" | "paid";

const theme = themeQuartz.withParams({
  fontFamily: "inherit",
  fontSize: 13,
  headerFontWeight: 700,
  headerBackgroundColor: "#f8fafc",
  headerTextColor: "#4a5568",
  borderColor: "#e2e8f0",
  rowHoverColor: "#f5f8ff",
  selectedRowBackgroundColor: "#e8efff",
  accentColor: "#1d4ed8",
  wrapperBorder: false,
  wrapperBorderRadius: 0,
  cellHorizontalPadding: 12,
});

// Who can be ticked for "approve & export": a plain proposal, or approved but not exported yet
const PAYABLE = ["proposed", "approved"];

// Slow enough to read a 4-choice question is about a minute; under 20 s with high accuracy is suspicious
const FAST = 20;

export default function EmployeeGrid({ rows, rules, filter, onOpen, onSelect }: {
  rows: EmployeeRow[]; rules: AwardRules; filter: Filter; onOpen: (id: string) => void; onSelect: (ids: string[]) => void;
}) {
  const minText = rules.minTextChapters ?? 0;
  const { t, pick, yen, lang } = useI18n();
  const data = useMemo(() => rows.filter((r) => matches(r, filter)), [rows, filter]);

  const cols = useMemo<ColDef<EmployeeRow>[]>(() => [
    {
      // The status sits next to the name, so it is clear who can be ticked for payment
      colId: "name", headerName: t("colName"), pinned: "left", width: 260,
      valueGetter: (p) => pick(p.data!.name, p.data!.nameEn),
      cellRenderer: (p: ICellRendererParams<EmployeeRow>) => {
        const st = statusOf(p.data!);
        return (
          <div className="cell-name">
            <div className="cell-name-top">
              <b>{pick(p.data!.name, p.data!.nameEn)}</b>
              <span className={`badge b-${st}`}>{t(`st_${st}` as never)}</span>
            </div>
            <span className="cell-dept">{pick(p.data!.dept, p.data!.deptEn)}</span>
          </div>
        );
      },
    },
    {
      colId: "time", headerName: t("colTime"), width: 105, type: "rightAligned",
      valueGetter: (p) => p.data!.metrics.minutes,
      valueFormatter: (p) => `${(p.value / 60).toFixed(1)}${lang === "ja" ? "時間" : " h"}`,
    },
    {
      colId: "acc", headerName: t("colAcc"), width: 90, type: "rightAligned",
      valueGetter: (p) => p.data!.metrics.accuracy,
      valueFormatter: (p) => (p.value == null ? "—" : `${p.value}%`),
    },
    {
      colId: "speed", headerName: t("colSpeed"), width: 105, type: "rightAligned",
      valueGetter: (p) => p.data!.metrics.medianSec,
      cellRenderer: (p: ICellRendererParams<EmployeeRow>) => p.value == null ? "—"
        : <span className={p.value < FAST ? "lo" : ""}>{p.value}{lang === "ja" ? "秒" : " s"}</span>,
    },
    {
      // Chapters read; red when the company requires more
      colId: "text", headerName: t("colText"), width: 95, type: "rightAligned",
      valueGetter: (p) => p.data!.textChapters,
      cellRenderer: (p: ICellRendererParams<EmployeeRow>) => <span className={minText > 0 && p.value < minText ? "lo" : ""}>{p.value}{lang === "ja" ? "章" : " ch"}</span>,
    },
    {
      // The checks that held, in words (empty when nothing stands out)
      colId: "checks", headerName: t("colChecks"), flex: 1, minWidth: 220, wrapText: true, autoHeight: true,
      valueGetter: (p) => p.data!.proposal.flags.map((f) => pick(...flagText(f, p.data!.metrics, rules))).join(" "),
      cellRenderer: (p: ICellRendererParams<EmployeeRow>) => <div className="check-note">{p.value || <span className="muted">—</span>}</div>,
    },
    {
      colId: "award", headerName: t("colAward"), width: 150, type: "rightAligned",
      valueGetter: (p) => { const a = p.data!.award ?? p.data!.proposal; return a.examFee + a.passBonus; },
      valueFormatter: (p) => yen(p.value),
    },
  ], [t, pick, yen, lang, minText, rules]);

  return (
    <div style={{ height: 620 }}>
      <AgGridReact<EmployeeRow>
        theme={theme}
        rowData={data}
        columnDefs={cols}
        defaultColDef={{ sortable: true, resizable: true, suppressMovable: true }}
        getRowId={(p) => p.data.userId}
        rowHeight={56}
        rowSelection={{ mode: "multiRow", isRowSelectable: (n) => !!n.data && PAYABLE.includes(statusOf(n.data)), headerCheckbox: true }}
        selectionColumnDef={{ pinned: "left", width: 48 }}
        onSelectionChanged={(e) => onSelect(e.api.getSelectedRows().map((r) => r.userId))}
        onCellClicked={(e) => { if (e.column.getColId() !== "ag-Grid-SelectionColumn") onOpen(e.data!.userId); }}
        rowClass="clickable-row"
        animateRows
      />
    </div>
  );
}

