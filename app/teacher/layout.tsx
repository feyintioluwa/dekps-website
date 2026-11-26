import type { ReactNode } from "react";
import { DialogProvider } from "@/lib/dialog";
import TeacherMobileNav from "./TeacherMobileNav";
import "./teacher-mobile-nav.css";

export default function TeacherLayout({
  children,
}: {
  children: ReactNode;
}) {
  return (
    <>
      {children}

      <DialogProvider>
        <TeacherMobileNav />
      </DialogProvider>
    </>
  );
}