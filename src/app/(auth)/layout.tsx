/** Sign in, register and password reset wear the same dark look as the phone app. */
export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return <div className="cue-theme min-h-screen">{children}</div>;
}
