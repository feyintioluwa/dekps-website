"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import Link from "next/link";
import ContentDialog from "@/lib/ContentDialog";
import { useNotice } from "@/lib/dialog";
import { fetchTeacherMe } from "./teacher-client";

export const RECENT_TOOLS: Record<string, string> = {
  "/teacher/assignments": "Assignments",
  "/teacher/cbt": "Tests & Exams",
  "/teacher/broadsheet": "Teacher Broadsheet",
  "/teacher/scores": "Scores",
  "/teacher/score-history": "Score Editing History",
  "/teacher/published-corrections": "Published Result Corrections",
};

const items = [
  { href: "/teacher", label: "Home", icon: "⌂" },
  { href: "/teacher/assignments", label: "Tasks", icon: "☷" },
  { href: "/teacher/scores", label: "Scores", icon: "▤" },
  { href: "/teacher/classes", label: "Classes", icon: "♙" },
] as const;

export default function TeacherMobileNav() {
  const pathname = usePathname();
  const notice = useNotice();

  const [authenticated, setAuthenticated] = useState(false);
  const [checkedPath, setCheckedPath] = useState<string | null>(null);
  const [account, setAccount] = useState<string | null>(null);
  const [moreOpen, setMoreOpen] = useState(false);
  const [signingOut, setSigningOut] = useState(false);

  useEffect(() => {
    let active = true;
    const request=pathname==="/teacher"?fetchTeacherMe():fetch("/api/teacher/navigation-session",{cache:"no-store",credentials:"same-origin"}).then(async response=>({ok:response.ok,status:response.status,data:await response.json()}));
    request
      .then(({ ok, data }) => {
        if (!active) return;
        const email = ok ? data.teacher?.email?.trim().toLowerCase() || null : null;
        setAccount(email);
        setAuthenticated(!!email);
        setCheckedPath(pathname);
      })
      .catch(() => {
        if (active) {
          setAuthenticated(false);
          setAccount(null);
          setCheckedPath(pathname);
        }
      });
    return () => { active = false; };
  }, [pathname]);

  // The homepage receives the verified profile directly from sign-in.
  // Listen for that result so the mobile navigation does not need another request.
  useEffect(() => {
    const syncAuth = (event: Event) => {
      const detail = (event as CustomEvent<{ email?: string | null }>).detail;
      const email = detail?.email?.trim().toLowerCase() || null;
      setAccount(email);
      setAuthenticated(!!email);
      setCheckedPath(window.location.pathname);
    };
    window.addEventListener("dkps:teacher-auth", syncAuth);
    return () => window.removeEventListener("dkps:teacher-auth", syncAuth);
  }, []);

  useEffect(() => {
    if (!authenticated || !account) return;

    const tool = Object.keys(RECENT_TOOLS).find(
      (path) =>
        pathname === path ||
        pathname.startsWith(path + "/")
    );

    if (!tool) return;

    try {
      localStorage.setItem(
        `dkps:teacher:last-tool:${account}`,
        tool
      );
    } catch {
      /* storage blocked */
    }
  }, [authenticated, account, pathname]);

  async function signOut() {
    if (signingOut) return;

    setSigningOut(true);

    try {
      const response = await fetch("/api/teacher/session", {
        method: "DELETE",
        credentials: "same-origin",
      });

      if (!response.ok) {
        throw new Error(
          "Could not log out. Please try again."
        );
      }

      setMoreOpen(false);
      setAuthenticated(false);
      setAccount(null);

      window.location.replace("/teacher");
    } catch (error) {
      await notice({
        title: "Logout unsuccessful",
        message:
          error instanceof Error
            ? error.message
            : "Could not log out. Please try again.",
        kind: "err",
        buttonText: "Okay",
      });

      setSigningOut(false);
    }
  }

  if (!authenticated || checkedPath === null) {
    return null;
  }

  const isActive = (href: string) =>
    href === "/teacher"
      ? pathname === "/teacher"
      : pathname === href ||
        pathname.startsWith(href + "/");

  const groups=[
    {title:"Overview",links:[["/teacher","⌂","Dashboard"]]},
    {title:"Teaching",links:[["/teacher/assignments","☷","Assignments"],["/teacher/cbt","✎","Tests & Exams"]]},
    {title:"Academic records",links:[["/teacher/broadsheet","▤","Online Broadsheet"],["/teacher/scores","▥","Excel Broadsheet"],["/teacher/score-submissions","✓","Score Submissions"],["/teacher/score-history","↺","Score History"],["/teacher/published-corrections","✎","Result Corrections"]]},
    {title:"Class management",links:[["/teacher/classes","♙","My Classes & Names"],["/teacher/subject-arrangement","↕","Subject Arrangement"]]},
    {title:"Account",links:[["/teacher/profile","○","Profile & Settings"]]}
  ];
  const moreActive=groups.flatMap(g=>g.links).some(([href])=>!items.some(i=>i.href===href)&&isActive(href));
  const menuGroups=groups.map(g=><section className="tch2-menu-group" key={g.title}><h3>{g.title}</h3>{g.links.map(([href,icon,label])=><Link href={href} key={href} className={isActive(href)?"active":""} aria-current={isActive(href)?"page":undefined} onClick={()=>setMoreOpen(false)}><span aria-hidden="true">{icon}</span>{label}</Link>)}</section>);
  return (
    <>
      <div
        className="teacher-mobile-nav-spacer"
        aria-hidden="true"
      />

      <aside className="tch2-sidebar" aria-label="Teacher desktop navigation">
        <Link href="/teacher" className="tch2-brand" style={{color:"inherit",textDecoration:"none"}}><img src="/assets/kps-logo.png" alt=""/><div><strong>DKPS</strong><small>TEACHER PORTAL</small></div></Link>
        {menuGroups}
        <button className="tch2-menu-logout" type="button" disabled={signingOut} onClick={()=>void signOut()}>{signingOut?"Signing out…":"Sign out"}</button>
      </aside>
      {moreOpen&&<ContentDialog title="Teacher tools" description="Choose a teaching or academic management area." wide onClose={()=>setMoreOpen(false)}><div className="tch2-menu-dialog" id="teacher-mobile-more">{menuGroups}<button className="tch2-menu-logout" type="button" disabled={signingOut} onClick={()=>void signOut()}>{signingOut?"Signing out…":"Sign out"}</button></div></ContentDialog>}
      <nav
        className="teacher-mobile-nav"
        aria-label="Teacher mobile navigation"
      >
        {items.map((item) => (
          <Link
            key={item.label}
            href={item.href}
            className={isActive(item.href) ? "active" : ""}
            aria-current={
              isActive(item.href) ? "page" : undefined
            }
          >
            <span
              className="teacher-mobile-nav-icon"
              aria-hidden="true"
            >
              {item.icon}
            </span>

            <span>{item.label}</span>
          </Link>
        ))}

        <button
          type="button"
          className={
            moreOpen || moreActive ? "active" : ""
          }
          aria-expanded={moreOpen}
          aria-controls="teacher-mobile-more"
          onClick={() => setMoreOpen((open) => !open)}
        >
          <span
            className="teacher-mobile-nav-icon"
            aria-hidden="true"
          >
            •••
          </span>

          <span>More</span>
        </button>
      </nav>
    </>
  );
}