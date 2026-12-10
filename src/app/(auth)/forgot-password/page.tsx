import type { Metadata } from "next";
import { AuthCard } from "@/components/form";
import { ForgotPasswordForm } from "./forgot-password-form";

export const metadata: Metadata = { title: "Reset your password · StudyNest" };

export default function ForgotPasswordPage() {
  return (
    <AuthCard title="Reset your password">
      <ForgotPasswordForm />
      <p className="mt-6 text-sm text-zinc-600">
        <a className="font-medium text-brand-700 underline" href="/sign-in">Back to sign in</a>
      </p>
    </AuthCard>
  );
}
