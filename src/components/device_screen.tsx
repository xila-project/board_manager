import type { Application } from "../board/board.ts";
import { english as text } from "../locales/english.ts";
import { ApplicationIcon } from "./application_icon.tsx";

// The programs of the firmware image that have an icon on the desk.
const SYSTEM = [
  { displayName: "Activity", icon: { text: "Ac", color: "#009688" } },
  { displayName: "File manager", icon: { text: "Fm", color: "#00bcd4" } },
  { displayName: "Settings", icon: { text: "Se", color: "#9e9e9e" } },
  { displayName: "Terminal", icon: { text: ">_", color: "#000000" } },
];
const COLUMNS = 4;
const ICONS_ON_PAGE = 12;

/** The first page of the desk of Xila, drawn with the sizes of a 480 x 320 screen. */
export function DeviceScreen({
  applications,
}: {
  applications: readonly Application[];
}) {
  const icons = [...SYSTEM, ...applications]
    .sort((left, right) =>
      left.displayName.localeCompare(right.displayName, "en"),
    )
    .slice(0, ICONS_ON_PAGE);
  const names = icons.map(({ displayName }) => displayName).join(", ");
  return (
    <div className="xila-screen">
      <svg
        viewBox="0 0 480 320"
        role="img"
        aria-label={text.board.screen(names)}
      >
        <rect width="480" height="320" fill="#0a0a0c" />
        <rect width="480" height="25" fill="#28282a" />
        <text x="240" y="18" textAnchor="middle" fontSize="14" fill="#b4b4b4">
          10:28
        </text>
        <rect x="454" y="8" width="16" height="9" rx="2" fill="#ffffff" />
        {icons.map(({ displayName, icon }, index) => {
          const x = 96 * (1 + (index % COLUMNS));
          const y = 42 + 80 * Math.floor(index / COLUMNS);
          return (
            <g key={displayName}>
              <ApplicationIcon icon={icon} x={x - 24} y={y} />
              <text
                x={x}
                y={y + 60}
                textAnchor="middle"
                fontSize="11"
                fill="#f0f0f0"
              >
                {displayName}
              </text>
            </g>
          );
        })}
        <rect x="180" y="281" width="120" height="5" rx="2.5" fill="#9e9ea0" />
      </svg>
    </div>
  );
}
