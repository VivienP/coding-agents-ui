import type { SVGProps } from "react";

/** This unofficial build's own mark: one chat with two sub-chats. */
export function BrandGlyph(props: SVGProps<SVGSVGElement>) {
  return (
    <svg {...props} viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg">
      <path d="M6 6V18.5H17M6 12H17" fill="none" stroke="currentColor" strokeWidth="2.25" />
      <circle cx="6" cy="5" r="3.5" fill="currentColor" />
      <circle cx="18" cy="12" r="3" fill="currentColor" />
      <circle cx="18" cy="18.5" r="3" fill="currentColor" />
    </svg>
  );
}
