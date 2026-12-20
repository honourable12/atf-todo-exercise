import { Redirect } from "wouter";
import { useAuth } from "@/_core/useAuth";

/** Root: send signed-in users to their lists, everyone else to the login page. */
export default function Home() {
  const { user, isLoading } = useAuth();
  if (isLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center text-sm text-muted-foreground">
        Loading…
      </div>
    );
  }
  return <Redirect to={user ? "/lists" : "/login"} />;
}
