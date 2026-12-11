import type { Metadata } from "next";
import { AuthCard } from "@/components/form";
import { SignUpForm } from "./sign-up-form";

export const metadata: Metadata = { title: "Create an account · StudyNest" };

export default function SignUpPage() {
  return (
    <AuthCard title="Create your account" intro="Free for students and hosts. Takes about a minute.">
      <SignUpForm />
      <p className="mt-6 text-sm text-zinc-600">
        Already have an account? <a className="font-medium text-brand-700 underline" href="/sign-in">Sign in</a>
      </p>
    </AuthCard>
  );
}
