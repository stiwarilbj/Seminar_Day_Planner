/** Pages are addressed by the part after "#", which works on any static host. */

import { useLayoutEffect, useState } from "preact/hooks";

export const ROUTES = {
  start: "#/",
  submit: "#/submit",
  overview: "#/staff/overview",
  imports: "#/staff/imports",
  seminars: "#/staff/seminars",
  builder: "#/staff/builder",
  results: "#/staff/results",
  settings: "#/staff/settings",
  privacy: "#/privacy",
} as const;

export type RouteName = keyof typeof ROUTES;

export function currentRoute(): RouteName {
  const match = Object.entries(ROUTES).find(([, hash]) => hash === location.hash);
  return (match?.[0] as RouteName | undefined) ?? "start";
}

export function navigate(route: RouteName): void {
  location.hash = ROUTES[route];
}

export function useRoute(): RouteName {
  const [route, setRoute] = useState(currentRoute);
  useLayoutEffect(() => {
    const update = () => setRoute(currentRoute());
    window.addEventListener("hashchange", update);
    return () => window.removeEventListener("hashchange", update);
  }, []);
  return route;
}
