"use client";

import Link from "next/link";
import { ChevronDown, Menu, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { LogoutButton } from "@/components/auth/logout-button";
import type { CurrentUser } from "@/lib/workspace";

export type WorkspacePage = "dashboard" | "analysis" | "practice" | "coach" | "report" | "badges" | "settings";

const links = [
  { id: "dashboard", href: "/dashboard", label: "대시보드" },
  { id: "analysis", href: "/practice", label: "음성 분석" },
  { id: "practice", href: "/practice?mode=interview", label: "상황별 연습" },
  { id: "coach", href: "/coach", label: "AI 코치" },
  { id: "report", href: "/report", label: "성장 리포트" },
];

export function SiteHeader({ active, user, loading }: { active?: WorkspacePage; user: CurrentUser | null; loading?: boolean }) {
  const [menu, setMenu] = useState<"navigation" | "account" | null>(null);
  const header = useRef<HTMLElement>(null);
  const toggle = useRef<HTMLButtonElement>(null);
  const profile = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!menu) return;
    function closeOutside(event: Event) {
      if (!header.current?.contains(event.target as Node)) setMenu(null);
    }
    function escape(event: KeyboardEvent) {
      if (event.key === "Escape") {
        (menu === "account" ? profile : toggle).current?.focus();
        setMenu(null);
      }
    }
    document.addEventListener("pointerdown", closeOutside);
    document.addEventListener("focusin", closeOutside);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", closeOutside);
      document.removeEventListener("focusin", closeOutside);
      document.removeEventListener("keydown", escape);
    };
  }, [menu]);

  return (
    <header className="madi-header" ref={header}>
      <Link className="madi-brand" href="/" aria-label="마디마디 홈" onClick={() => setMenu(null)}>마디마디</Link>
      <button type="button" className="madi-toggle" ref={toggle} aria-controls="site-nav" aria-label="메뉴" aria-expanded={!!menu}
        onClick={() => setMenu(menu ? null : "navigation")}>{menu ? <X /> : <Menu />}</button>
      <nav id="site-nav" aria-label="주요 메뉴" className={menu ? "open" : ""}>
        {links.map(({ id, href, label }) => (
          <a key={id} href={href} aria-current={id === active ? "page" : undefined}>{label}</a>
        ))}
        {user ? (
          <div className="madi-user">
            <button type="button" ref={profile} aria-expanded={menu === "account"} aria-controls="user-nav"
              onClick={() => setMenu(menu === "account" ? (window.matchMedia("(max-width: 900px)").matches ? "navigation" : null) : "account")}>
              <span>{user.name}님</span><ChevronDown size={16} />
            </button>
            <div id="user-nav" hidden={menu !== "account"}>
              <a href="/badges" aria-current={active === "badges" ? "page" : undefined}>배지</a>
              <a href="/settings" aria-current={active === "settings" ? "page" : undefined}>설정</a>
              <LogoutButton />
            </div>
          </div>
        ) : !loading && <><a href="/login">로그인</a><a href="/signup">회원 가입</a></>}
      </nav>
    </header>
  );
}
