import type { ReactNode } from "react";
import { Link, useLocation } from "wouter";
import { CheckCircle2, LogOut } from "lucide-react";
import { useAuth } from "@/_core/useAuth";
import { Button } from "@/components/ui/button";
import ThemeToggle from "@/components/ThemeToggle";

/**
 * Shared chrome for every signed-in page: a slim sticky header with the wordmark,
 * the signed-in email and a log-out button. Kept in one place so the header does
 * not drift between /lists and /lists/:id.
 */
export default function AppShell({ children }: { children: ReactNode }) {
  const { user, logout } = useAuth();
  const [, navigate] = useLocation();

  async function onLogout() {
    await logout();
    navigate("/login");
  }

  return (
    <div className="min-h-screen bg-background">
      <header className="sticky top-0 z-10 border-b border-border/70 bg-background/85 backdrop-blur">
        <div className="mx-auto flex h-14 max-w-3xl items-center justify-between gap-3 px-4 sm:px-6">
          <Link to="/lists" className="flex items-center gap-2 font-semibold tracking-tight">
            <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-primary text-primary-foreground">
              <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
            </span>
            <span className="text-[15px]">ATF To-Do</span>
          </Link>
          <div className="flex items-center gap-2">
            <span className="hidden max-w-[16rem] truncate text-xs text-muted-foreground sm:inline">
              {user?.email}
            </span>
            <ThemeToggle />
            <Button variant="ghost" size="sm" onClick={() => void onLogout()} aria-label="Log out">
              <LogOut className="h-4 w-4" aria-hidden="true" />
              <span className="hidden sm:inline">Log out</span>
            </Button>
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-3xl px-4 py-8 sm:px-6 sm:py-10">{children}</main>
    </div>
  );
}
