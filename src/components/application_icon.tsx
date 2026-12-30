import type { ApplicationIcon as Icon } from "../board/board.ts";

/** The icon that Xila draws for an application: a colour and two letters. */
export function ApplicationIcon({
  icon,
  size = 48,
  x,
  y,
}: {
  icon: Icon;
  size?: number;
  x?: number;
  y?: number;
}) {
  return (
    <svg
      className="application-icon"
      width={size}
      height={size}
      x={x}
      y={y}
      viewBox="0 0 48 48"
      aria-hidden="true"
    >
      <rect width="48" height="48" rx="12" fill={icon.color} />
      <text x="24" y="33.5" textAnchor="middle" fontSize="28" fill="#ffffff">
        {icon.text}
      </text>
    </svg>
  );
}
