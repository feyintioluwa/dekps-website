import type { Metadata } from "next";
import type { ReactNode } from "react";
import { DialogProvider } from "@/lib/dialog";
import TeacherMobileNav from "./TeacherMobileNav";
import "./teacher-mobile-nav.css";
import "./teacher-v2.css";

export const metadata: Metadata = {
  title: "Teacher Portal | DKPS",
  description: "De Kings Perfection Private School Teacher Portal",
};

export default function TeacherLayout({
  children,
}: {
  children: ReactNode;
}) {
  return (
    <div className="tch2-shell">
      <div className="tch2-shell-content">{children}</div>

      <DialogProvider>
        <TeacherMobileNav />
      </DialogProvider>
    </div>
  );
}