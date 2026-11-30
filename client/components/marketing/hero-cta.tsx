"use client";

import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { useUser } from "@/context/user-context";
import { Button } from "@/components/ui/button";

interface HeroCtaProps {
  showSecondary?: boolean;
}

export function HeroCta({ showSecondary = true }: HeroCtaProps) {
  const { user, loading } = useUser();

  if (!loading && user) {
    return (
      <Button nativeButton={false} render={<Link href="/dashboard" className="flex items-center" />} size="lg" >

          Go to Dashboard
          <ArrowRight className="ml-2 h-4 w-4" />

      </Button>
    );
  }

  return (
    <div className="flex flex-wrap items-center justify-center gap-3">

        <Button nativeButton={false} render={<Link href="/signup"/>} size="lg" >

          Start Monitoring Free
          <ArrowRight className="ml-2 h-4 w-4" />

      </Button>

      {showSecondary && (

          <Button nativeButton={false} variant="outline" render={<Link href="/login"/>} size="lg" >
          Sign in
        </Button>
      )}
    </div>
  );
}
