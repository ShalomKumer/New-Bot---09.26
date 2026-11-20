import { createBrowserRouter, type RouteObject } from 'react-router';
import { App, type AppProps } from './App.js';
import { SomethingWentWrongPage } from './pages/system/SomethingWentWrongPage.js';

/**
 * The route table of the router: one catch-all route that holds the whole app, whose own `<Routes>` still choose the page. The router is
 * a data router only for what a component router cannot do - `useBlocker`, which asks before a person leaves a page with unsaved changes
 * (docs/design/foundations.md, ADR-2). There is no loader and no action: nothing is fetched or sent by the router.
 *
 * The error element is the last stop for what the router itself meets, above the error boundary around the pages: without it React
 * Router draws its own screen, with the error's message in it, and no message may reach a visitor (iron rule S4). It is the page that
 * says "something went wrong" and nothing else, and it does not receive the error.
 */
export const appRoutes = (props: AppProps): RouteObject[] => [
  { path: '*', element: <App {...props} />, errorElement: <SomethingWentWrongPage /> },
];

/** The browser's router, made once at start. */
export const createAppRouter = (props: AppProps) => createBrowserRouter(appRoutes(props));
