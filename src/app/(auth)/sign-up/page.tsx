import type { Metadata } from "next";
import { AuthCard } from "@/components/form";
import { isPublicLaunch } from "@/lib/public-site";
import { SignUpForm } from "./sign-up-form";

export const metadata: Metadata = { title: "Create an Account · StudyNest" };

export default function SignUpPage() {
  return (
    <AuthCard title="Create Your Account" intro="Free for students and hosts. Takes about a minute.">
      <SignUpForm />
      {/* Sign-in isn't open yet on the public site (D-079). */}
      {!isPublicLaunch() && (
        <p className="mt-6 text-sm text-zinc-600">
          Already have an account? <a className="font-medium text-brand-700 underline" href="/sign-in">Sign in</a>
        </p>
      )}
    </AuthCard>
  );
}
