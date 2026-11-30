import type { ReactNode } from "react";
import TwoColumnWithSidebar from "@/components/layout/TwoColumnWithSidebar";


export default function ProjectsIndexLayout({
  children,
}: {
  children: ReactNode;
}) {
  return <TwoColumnWithSidebar>{children}</TwoColumnWithSidebar>;
}
