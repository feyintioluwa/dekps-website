import type { Metadata } from "next";
import type { ReactNode } from "react";
import { DialogProvider } from "@/lib/dialog";
import TeacherMobileNav from "./TeacherMobileNav";
import "./teacher-mobile-nav.css";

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
    <>
      {children}

      <DialogProvider>
        <TeacherMobileNav />
      </DialogProvider>
    </>
  );
}