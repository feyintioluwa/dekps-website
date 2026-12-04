"use client";

import { createContext, FormEvent, ReactNode, useContext, useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import "./shell.css";
import { DialogProvider } from "./Dialog";
import ContentDialog from "@/lib/ContentDialog";
import "./admin-v2.css";

const Ctx = createContext("");
export const useAdminKey = () => useContext(Ctx);

const NAV = [
  ["/admin", "📊", "Dashboard"],
  ["/admin/students", "👩‍🎓", "Students & PINs"],
  ["/admin/electives", "🧪", "SSS Subjects"],
  ["/admin/subjects", "📚", "Class Subjects"],
  ["/admin/broadsheet", "📑", "Scores & Results"],
  ["/admin/published-corrections", "🔔", "Correction Requests"],
  ["/admin/score-submissions", "✅", "Score Approvals"],
  ["/admin/cbt", "📝", "Tests & Exams"],
  ["/admin/test-access", "🔒", "Test Access"],
  ["/admin/assignments", "📋", "Assignments"],
  ["/admin/teachers", "🧑‍🏫", "Teachers"],
  ["/admin/notices", "📢", "Notices"],
  ["/admin/prefects", "🎖️", "Prefects"],
  ["/admin/terms", "📅", "Terms & Sessions"],
] as const;

const STORE = "dkpsAdminKey";

async function verify(k: string) {
  const r = await fetch("/api/admin/session", { headers: { "x-admin-key": k } });
  return r.ok;
}

export default function AdminShell({ children }: { children: ReactNode }) {
  const [key, setKey] = useState<string | null>(null); // null = checking, "" = logged out
  const [input, setInput] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [current, setCurrent] = useState("");
  const [menu, setMenu] = useState(false);
  const [pendingCorrections, setPendingCorrections] = useState<number | null>(null);
  const path = usePathname();

  useEffect(() => {
    const saved = sessionStorage.getItem(STORE);
    if (!saved) { setKey(""); return; }
    verify(saved).then((ok) => {
      if (ok) setKey(saved);
      else { sessionStorage.removeItem(STORE); setKey(""); }
    }).catch(()=>{setErr("Could not verify your session. Please sign in again.");setKey("");});
  }, []);

  useEffect(()=>{
    if(!key){setPendingCorrections(null);return;}
    let active=true;
    const controller=new AbortController();
    async function refresh(){
      try{
        const r=await fetch("/api/admin/dashboard-notices",{headers:{"x-admin-key":key!},cache:"no-store",signal:controller.signal});
        if(!r.ok)throw Error("Could not load status");
        const d=await r.json();if(!active)return;
        setCurrent(d.termError?"Term unavailable":d.current?`${d.current.term} — ${d.current.session}`:"No current term set");
        setPendingCorrections(typeof d.corrections==="number"?d.corrections:null);
      }catch{if(active)setPendingCorrections(null);}
    }
    void refresh();const interval=setInterval(()=>void refresh(),60000);
    return()=>{active=false;clearInterval(interval);controller.abort();};
  },[key,path]);
  async function login(e: FormEvent) {
    e.preventDefault();
    setErr(""); setBusy(true);
    try {
      if (await verify(input.trim())) {
        sessionStorage.setItem(STORE, input.trim());
        setKey(input.trim());
      } else setErr("Wrong admin key.");
    } catch { setErr("Could not reach the server."); }
    setBusy(false);
  }
  function logout() { setMenu(false); sessionStorage.removeItem(STORE); setKey(""); setInput(""); setCurrent(""); }

  if (key === null) return <div className="gate"><p style={{ color: "#fff" }}>Loading…</p></div>;

  if (!key)
    return (
      <div className="gate">
        <form onSubmit={login}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/assets/kps-logo.png" alt="School logo" />
          <h2>DKPS Admin Portal</h2>
          <p>Enter your admin key to continue.</p>
          <input type="password" placeholder="Admin key" value={input} onChange={(e) => setInput(e.target.value)} autoFocus />
          {err && <div className="err">{err}</div>}
          <button disabled={busy || !input.trim()}>{busy ? "Checking…" : "Sign in"}</button>
        </form>
      </div>
    );

  const groups=[
    {name:"Overview",links:["/admin"]},
    {name:"Student & staff management",links:["/admin/students","/admin/electives","/admin/prefects","/admin/teachers"]},
    {name:"Academics",links:["/admin/subjects","/admin/broadsheet","/admin/score-submissions","/admin/published-corrections"]},
    {name:"Examinations",links:["/admin/cbt","/admin/test-access"]},
    {name:"Administration",links:["/admin/assignments","/admin/notices","/admin/terms"]}
  ];
  const menuGroups=groups.map(group=><section key={group.name} className="adm2-nav-group"><h2>{group.name}</h2>{group.links.map(url=>{
    const item=NAV.find(([href])=>href===url)!;const [href,icon,label]=item;
    return <Link key={href} href={href} className={path===href?"on":""} aria-current={path===href?"page":undefined} onClick={()=>setMenu(false)}><span aria-hidden="true">{icon}</span><span>{label}</span>{href==="/admin/published-corrections"&&!!pendingCorrections&&<b className="adm2-nav-count">{pendingCorrections}</b>}</Link>;
  })}</section>);
  const title = NAV.find(([href]) => href === path)?.[2] ?? "Admin";

  return (
    <Ctx.Provider value={key}>
      <DialogProvider>
        <div className="shell">
          <aside className="shell-side">
            <div className="shell-brand">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/assets/kps-logo.png" alt="" />
              <b>De Kings Perfection<small>ADMIN PORTAL</small></b>
              <button className="shell-burger" aria-label="Menu" onClick={() => setMenu((m) => !m)}>{menu ? "✕" : "☰"}</button>
            </div>
            <nav className="shell-nav" aria-label="Admin navigation">{menuGroups}</nav>
            <div className="shell-foot">
              <Link href="/">View website</Link>
              <button onClick={logout}>Sign out</button>
            </div>
          </aside>
          <div className="shell-main">
            <div className="shell-top"><h1>{title}</h1><span>{current}</span></div>
            <div className="shell-body">{children}</div>
          </div>
          <nav className="adm2-mobile-nav" aria-label="Quick admin navigation">
            {([["/admin","⌂","Home"],["/admin/students","♙","People"],["/admin/broadsheet","▤","Scores"],["/admin/cbt","✎","CBT"]] as const).map(([href,icon,label])=><Link key={href} href={href} className={path===href?"on":""} aria-current={path===href?"page":undefined}><span aria-hidden="true">{icon}</span><small>{label}</small></Link>)}
            <button type="button" className={menu?"on":""} onClick={()=>setMenu(true)} aria-expanded={menu}><span aria-hidden="true">•••</span><small>More</small></button>
          </nav>
          {menu&&<ContentDialog title="Admin tools" description="Choose a management area." onClose={()=>setMenu(false)} wide><div className="adm2-menu-dialog">{menuGroups}<div className="adm2-menu-foot"><Link href="/" onClick={()=>setMenu(false)}>View website</Link><button type="button" onClick={logout}>Sign out</button></div></div></ContentDialog>}
        </div>
      </DialogProvider>
    </Ctx.Provider>
  );
}
