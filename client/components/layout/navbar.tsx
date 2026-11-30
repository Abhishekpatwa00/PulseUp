"use client";

import Link from "next/link";
import { Activity, LogOut } from "lucide-react";
import { useUser } from "@/context/user-context";
import { Button } from "@/components/ui/button";

export function Navbar() {
  const { user, signOut } = useUser();

  return (
    <header className="border-b bg-background">
      <div className="mx-auto flex h-14 max-w-6xl items-center justify-between px-4">
        <Link
          href="/dashboard"
          className="flex items-center gap-2 font-semibold tracking-tight"
        >
          <Activity className="h-5 w-5 text-primary" />
          <span>PulseUp</span>
        </Link>

        <div className="flex items-center gap-4">
          {user?.email && (
            <span className="hidden text-sm text-muted-foreground sm:inline">
              {user.email}
            </span>
          )}
          <Button variant="ghost" size="sm" onClick={signOut}>
            <LogOut className="mr-2 h-4 w-4" />
            Sign out
          </Button>
        </div>
      </div>
    </header>
  );
}
