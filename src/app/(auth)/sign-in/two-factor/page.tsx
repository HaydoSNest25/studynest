import type { Metadata } from "next";
import { AuthCard } from "@/components/form";
import { PHOTOS } from "@/lib/photos";
import { TwoFactorForm } from "./two-factor-form";

export const metadata: Metadata = { title: "Enter your code · StudyNest" };

export default function TwoFactorPage() {
  return (
    <AuthCard title="Enter your code" intro="One more step to keep your account safe." photo={PHOTOS.studentDesk}>
      <TwoFactorForm />
    </AuthCard>
  );
}
