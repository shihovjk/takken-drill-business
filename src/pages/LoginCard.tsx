import type { ReactNode } from "react";
import { useI18n } from "../i18n";

// The card around the sign-in and choose-a-password screens
export default function LoginCard({ children }: { children: ReactNode }) {
  const { t, lang, setLang } = useI18n();
  return (
    <div className="login">
      <div className="card login-card">
        <div className="row" style={{ marginBottom: 14 }}>
          <span className="brand-mark" style={{ color: "#fff" }}>宅</span>
          <span className="spacer" />
          <div className="lang" style={{ borderColor: "var(--line)" }}>
            <button className={lang === "ja" ? "on" : ""} style={{ color: lang === "ja" ? "#fff" : "var(--ink-2)", background: lang === "ja" ? "var(--ink)" : "none" }} onClick={() => setLang("ja")}>日本語</button>
            <button className={lang === "en" ? "on" : ""} style={{ color: lang === "en" ? "#fff" : "var(--ink-2)", background: lang === "en" ? "var(--ink)" : "none" }} onClick={() => setLang("en")}>EN</button>
          </div>
        </div>
        <h1>{t("appName")}<span className="biz-tag">for Business</span></h1>
        <p className="lead">{t("tagline")}</p>
        {children}
      </div>
    </div>
  );
}
