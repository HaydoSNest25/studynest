// Plain-English messages for login errors. Unknown codes get a generic message
// so internal details never reach the screen.
const messages: Record<string, string> = {
  INVALID_EMAIL_OR_PASSWORD: "That email and password don't match. Check them and try again.",
  EMAIL_NOT_VERIFIED: "Please confirm your email first. We've just sent you a new link.",
  PASSWORD_TOO_SHORT: "Your password needs at least 12 characters.",
  PASSWORD_TOO_LONG: "Your password can be at most 128 characters.",
  INVALID_EMAIL: "That doesn't look like an email address.",
  INVALID_TOKEN: "That link has expired or was already used. Please ask for a new one.",
  INVALID_CODE: "That code didn't work. Check your authenticator app and try again.",
  INVALID_PASSWORD: "That password isn't right.",
  TOO_MANY_ATTEMPTS: "Too many attempts. Please wait a few minutes and try again.",
  VERIFICATION_FAILED: "We couldn't confirm you're a person. Please tick the check box again.",
  MISSING_RESPONSE: "Please wait for the \"I'm a person\" check to finish, then try again.",
};

export function authErrorMessage(error: { code?: string; status?: number; message?: string } | null | undefined): string {
  if (!error) return "";
  if (error.status === 429) return messages.TOO_MANY_ATTEMPTS!;
  if (error.status === 403 && error.message?.includes("not active")) return error.message;
  return (error.code && messages[error.code]) || "Something went wrong. Please try again.";
}
