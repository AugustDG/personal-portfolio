import type { ReactNode } from "react";
import TwoColumnWithSidebar from "@/components/layout/TwoColumnWithSidebar";


export default function PhotosIndexLayout({
  children,
}: {
  children: ReactNode;
}) {
  return <TwoColumnWithSidebar>{children}</TwoColumnWithSidebar>;
}
