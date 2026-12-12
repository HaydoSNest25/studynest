import type { Metadata } from "next";
import { AuthCard } from "@/components/form";
import { PHOTOS } from "@/lib/photos";
import { SignInForm } from "./sign-in-form";

export const metadata: Metadata = { title: "Sign in · StudyNest" };

export default function SignInPage() {
  return (
    <AuthCard title="Welcome Back" intro="Sign in to your StudyNest account." photo={PHOTOS.studentDesk}>
      <SignInForm />
      <p className="mt-6 text-sm text-zinc-600">
        <a className="font-medium text-brand-700 underline" href="/forgot-password">Forgot your password?</a>
      </p>
      <p className="mt-2 text-sm text-zinc-600">
        New to StudyNest? <a className="font-medium text-brand-700 underline" href="/sign-up">Create an account</a>
      </p>
    </AuthCard>
  );
}
