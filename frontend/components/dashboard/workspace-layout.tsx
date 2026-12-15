import type { ReactNode } from "react";

import { SiteHeader, type WorkspacePage } from "@/components/dashboard/sidebar";
import type { CurrentUser } from "@/lib/workspace";

type WorkspaceLayoutProps = {
  active: WorkspacePage;
  user: CurrentUser;
  title: string;
  description: string;
  children: ReactNode;
};

export function WorkspaceLayout({ active, user, title, description, children }: WorkspaceLayoutProps) {
  return (
    <div className="mm-shell">
      <SiteHeader active={active} user={user} />
      <main className={`mm-main mm-page-${active}`}>
        <div className={["dashboard", "practice", "analysis"].includes(active) ? "mm-heading" : "sr-only"}>
          <h1>{title}</h1>
          <p>{description}</p>
        </div>
        {children}
      </main>
    </div>
  );
}

export function WorkspaceLoading({ label = "화면을 불러오는 중입니다…" }: { label?: string }) {
  return <main className="mm-loading"><span className="mm-loading-dot" />{label}</main>;
}

export function WorkspaceError({ message }: { message: string }) {
  return (
    <main className="mm-loading mm-error-state">
      <strong>{message}</strong>
      <button type="button" onClick={() => window.location.reload()}>다시 시도</button>
    </main>
  );
}
