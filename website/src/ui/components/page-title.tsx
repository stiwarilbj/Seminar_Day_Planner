import { useLayoutEffect, useRef } from "preact/hooks";

let isFirstPage = true;

/** Names the browser tab, and tells screen readers about the new page by moving the focus. */
export function PageTitle({ children }: { children: string }) {
  const heading = useRef<HTMLHeadingElement>(null);
  // Not useEffect: that runs a moment later, and would take the focus from a box already in use.
  useLayoutEffect(() => {
    document.title = `${children} | Seminar Day Planner`;
    if (!isFirstPage) {
      window.scrollTo(0, 0);
      heading.current?.focus({ preventScroll: true });
    }
    isFirstPage = false;
  }, [children]);
  return (
    <h1 ref={heading} class="page-title" tabIndex={-1}>
      {children}
    </h1>
  );
}
