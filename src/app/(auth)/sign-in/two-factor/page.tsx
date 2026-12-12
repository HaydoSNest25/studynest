import type { Metadata } from "next";
import { AuthCard } from "@/components/form";
import { PHOTOS } from "@/lib/photos";
import { TwoFactorForm } from "./two-factor-form";

export const metadata: Metadata = { title: "Enter Your Code · StudyNest" };

export default function TwoFactorPage() {
  return (
    <AuthCard title="Enter Your Code" intro="One more step to keep your account safe." photo={PHOTOS.studentDesk}>
      <TwoFactorForm />
    </AuthCard>
  );
}
