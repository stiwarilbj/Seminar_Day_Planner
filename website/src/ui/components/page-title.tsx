import { useEffect, useRef } from "preact/hooks";

let isFirstPage = true;

/** Names the browser tab, and tells screen readers about the new page by moving the focus. */
export function PageTitle({ children }: { children: string }) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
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
