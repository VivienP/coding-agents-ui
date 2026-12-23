import { useGT } from "gt-react";
import { ArrowDownIcon, ArrowUpIcon, ChevronRightIcon } from "lucide-react";
import type { MouseEvent } from "react";

import { cn } from "~/lib/utils";
import { useSubchatExchange } from "./subchatExchanges";

/** One level of the tree, and the first level's line, which meets the top chat's chevron. */
const LEVEL_PX = 20;
const FIRST_LINE_PX = 18;
const lineX = (level: number) => FIRST_LINE_PX + (level - 1) * LEVEL_PX;

/** Where a nested row's own surface starts. */
export const subchatIndent = (level: number) => lineX(level) + 16;

/**
 * The lines that join a sub-chat to its parent and siblings. The color is opaque, so a line that
 * reaches over the gap above its row does not darken where it meets the one it continues.
 */
export function SubchatConnector({ rails }: { rails: string }) {
  const own = rails.length;
  return (
    <span
      aria-hidden
      className="pointer-events-none absolute inset-0 text-sidebar-foreground opacity-40"
    >
      {[...rails].map((rail, index) => {
        const level = index + 1;
        if (level < own && rail !== "|") return null;
        return (
          <span
            key={level}
            className={cn(
              "absolute -top-[3px] w-px bg-current",
              rail === "|" ? "bottom-0" : "bottom-[calc(50%+6px)]",
            )}
            style={{ insetInlineStart: lineX(level) }}
          />
        );
      })}
      <svg
        viewBox="0 0 15 12"
        fill="none"
        stroke="currentColor"
        strokeLinecap="round"
        strokeLinejoin="round"
        className="absolute top-[calc(50%-6px)] h-3 w-[15px] rtl:-scale-x-100"
        style={{ insetInlineStart: lineX(own) }}
      >
        <path d="M.5 0q0 6 6 6h7M10.5 3l3 3-3 3" />
      </svg>
    </span>
  );
}

/** Folds or unfolds a chat's sub-chats. The row itself opens the chat. */
export function SubchatToggle(props: {
  title: string;
  collapsed: boolean;
  hiddenCount: number;
  onToggle: () => void;
}) {
  const gt = useGT();
  const { title, collapsed, hiddenCount } = props;
  const toggle = (event: MouseEvent) => {
    event.preventDefault();
    event.stopPropagation();
    props.onToggle();
  };
  return (
    <button
      type="button"
      data-subchat-toggle
      aria-expanded={!collapsed}
      aria-label={
        collapsed
          ? gt`Show the ${{ hiddenCount }} sub-chats of ${{ title }}`
          : gt`Hide the sub-chats of ${{ title }}`
      }
      onClick={toggle}
      onPointerDown={(event) => event.stopPropagation()}
      className="-ms-1 -me-0.5 inline-flex size-5 shrink-0 cursor-pointer items-center justify-center rounded-sm text-icon-muted outline-none hover:bg-sidebar-row-hover hover:text-sidebar-foreground focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
    >
      <ChevronRightIcon
        aria-hidden
        className={cn(
          "size-3.5 transition-transform motion-reduce:transition-none",
          collapsed ? "rtl:rotate-180" : "rotate-90",
        )}
      />
    </button>
  );
}

/**
 * The arrow of an exchange with another chat of the family: gray first, then filled with blue the
 * way the information goes. index.css holds the motion.
 */
export function SubchatExchangeArrow({ keys }: { keys: readonly string[] }) {
  const gt = useGT();
  const exchange = useSubchatExchange(keys);
  if (exchange === null) return null;
  const up = exchange.direction === "up";
  const Icon = up ? ArrowUpIcon : ArrowDownIcon;
  return (
    <span
      key={exchange.id}
      role="img"
      aria-label={up ? gt`Reported to another chat` : gt`Received from another chat`}
      data-testid="subchat-exchange"
      data-direction={exchange.direction}
      className="subchat-exchange relative inline-flex size-3.5 shrink-0 text-icon-muted"
    >
      <Icon aria-hidden className="size-3.5" />
      <Icon
        aria-hidden
        className="subchat-exchange-fill absolute inset-0 size-3.5 text-info-foreground"
      />
    </span>
  );
}
