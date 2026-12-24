import { useI18n } from "../../i18n";
import type { Backend } from "../../lib/types";
import type { AdminData } from "./AdminApp";

// Payment CSVs exported so far, with the method each was made for. Each can be downloaded again.
export default function ExportsPage({ backend, data, notify }: { backend: Backend; data: AdminData; notify: (m: string) => void }) {
  const { t, yen } = useI18n();
  return (
    <div className="card" style={{ maxWidth: 760 }}>
      <h2>{t("exTitle")}</h2>
      <p className="muted" style={{ marginTop: 0 }}>{t("exLead")}</p>
      {data.exports.length === 0 ? <p className="muted">{t("exEmpty")}</p> : (
        <table className="amounts"><tbody>
          {data.exports.map((e) => (
            <tr key={e.id}>
              <td>{new Date(e.at).toLocaleString()}<span className="muted">　{e.count}{t("people")}</span></td>
              <td>{t(`pm_${e.method}`)}</td>
              <td>{yen(e.total)}</td>
              <td style={{ width: 1 }}>
                <button className="btn ghost" style={{ whiteSpace: "nowrap" }} onClick={() => backend.downloadCsv(e.id).catch((err) => notify(err instanceof Error ? err.message : String(err)))}>{t("exDownload")}</button>
              </td>
            </tr>
          ))}
        </tbody></table>
      )}
    </div>
  );
}
