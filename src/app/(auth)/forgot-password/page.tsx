import type { Metadata } from "next";
import { AuthCard } from "@/components/form";
import { PHOTOS } from "@/lib/photos";
import { ForgotPasswordForm } from "./forgot-password-form";

export const metadata: Metadata = { title: "Reset Your Password · StudyNest" };

export default function ForgotPasswordPage() {
  return (
    <AuthCard title="Reset Your Password" intro="We'll email you a link to choose a new one." photo={PHOTOS.studyBedroom}>
      <ForgotPasswordForm />
      <p className="mt-6 text-sm text-zinc-600">
        <a className="font-medium text-brand-700 underline" href="/sign-in">Back to sign in</a>
      </p>
    </AuthCard>
  );
}
