import { Route, Switch } from "wouter";
import Protected from "./_core/Protected";
import Home from "./pages/Home";
import Login from "./pages/Login";
import Signup from "./pages/Signup";
import Lists from "./pages/Lists";
import ListDetail from "./pages/ListDetail";

// Agent wires business routes here (wouter).
export default function App() {
  return (
    <Switch>
      <Route path="/" component={Home} />
      <Route path="/login" component={Login} />
      <Route path="/signup" component={Signup} />
      <Route path="/lists">
        <Protected>
          <Lists />
        </Protected>
      </Route>
      <Route path="/lists/:id">
        <Protected>
          <ListDetail />
        </Protected>
      </Route>
      <Route>
        {() => (
          <div className="flex min-h-screen flex-col items-center justify-center gap-3 p-8 text-center">
            <h1 className="text-xl font-semibold">Page not found</h1>
            <a href="/lists" className="text-sm text-primary underline-offset-4 hover:underline">
              Go to your lists
            </a>
          </div>
        )}
      </Route>
    </Switch>
  );
}
