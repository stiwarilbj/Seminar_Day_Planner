/** Every icon sits next to a text label, so screen readers skip it. */
export function Icon({
  path,
  size = 20,
  class: className = "",
}: {
  path: string;
  size?: number;
  class?: string;
}) {
  return (
    <svg
      class={`icon ${className}`}
      viewBox="0 0 24 24"
      width={size}
      height={size}
      aria-hidden="true"
    >
      <path d={path} />
    </svg>
  );
}
