import Link from "next/link";
import { Activity } from "lucide-react";

export default function AuthLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-muted/40 px-4 py-12">
      <Link
        href="/"
        className="mb-6 flex items-center gap-2 text-lg font-semibold tracking-tight"
      >
        <Activity className="h-5 w-5 text-primary" />
        <span>PulseUp</span>
      </Link>
      <div className="w-full max-w-sm">{children}</div>
    </div>
  );
}
