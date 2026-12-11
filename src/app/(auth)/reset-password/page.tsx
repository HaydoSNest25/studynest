import type { Metadata } from "next";
import { AuthCard } from "@/components/form";
import { PHOTOS } from "@/lib/photos";
import { ResetPasswordForm } from "./reset-password-form";

export const metadata: Metadata = { title: "Choose a new password · StudyNest" };

export default function ResetPasswordPage() {
  return (
    <AuthCard title="Choose a new password" photo={PHOTOS.studyBedroom}>
      <ResetPasswordForm />
    </AuthCard>
  );
}
