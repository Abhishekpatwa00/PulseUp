"use client";

import Link from "next/link";
import { Activity, ArrowRight } from "lucide-react";
import { useUser } from "@/context/user-context";
import { Button } from "@/components/ui/button";

export function LandingNavbar() {
  const { user, loading } = useUser();

  return (
    <header className="sticky top-0 z-50 border-b bg-background/80 backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4">
        <Link
          href="/"
          className="flex items-center gap-2 text-lg font-bold tracking-tight"
        >
          <Activity className="h-5 w-5 text-primary" />
          <span>
            <span className="text-primary">Pulse</span>Up
          </span>
        </Link>

        <nav className="ml-20 hidden items-center gap-6 text-sm text-muted-foreground md:flex">
          <a href="#features" className="transition-colors hover:text-foreground">
            Features
          </a>
          <a
            href="#how-it-works"
            className="transition-colors hover:text-foreground"
          >
            How it works
          </a>
        </nav>

        <div className="flex items-center gap-2">
          {!loading && user ? (

              <Button nativeButton={false} render={<Link href="/dashboard" className="flex items-center"/>} size="sm" >


                Open Dashboard
                <ArrowRight className="ml-1.5 h-4 w-4" />

            </Button>
          ) : (
            <>

                  <Button nativeButton={false} variant="ghost" render={<Link href="/login"/>} size="sm" >
                  Sign in

              </Button>

                 <Button nativeButton={false}  render={<Link href="/signup"/>} size="sm" >
                Get Started
              </Button>
            </>
          )}
        </div>
      </div>
    </header>
  );
}
