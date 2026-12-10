import type { Metadata } from "next";
import { AuthCard } from "@/components/form";
import { TwoFactorForm } from "./two-factor-form";

export const metadata: Metadata = { title: "Enter your code · StudyNest" };

export default function TwoFactorPage() {
  return (
    <AuthCard title="Enter your code">
      <TwoFactorForm />
    </AuthCard>
  );
}
