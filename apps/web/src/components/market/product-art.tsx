import { cn } from "@agrilink/ui/lib/utils";
import { CategoryIcon } from "./category-icon";

/**
 * Drawn packshots for listings without a photo: the thing you would carry home (a sack, a bottle,
 * a jerrycan, a tool), in the colour of its category. Decorative; the title is always next to it.
 */
type Pack = "sack" | "pouch" | "bottle" | "jerrycan" | "tools" | "basket" | "crate";
type Look = { pack: Pack; from: string; to: string; main: string; dark: string; fill: string };

/** By the icon name stored in MarketCategory.icon. */
const LOOKS: Record<string, Look> = {
  Sprout: look("pouch", "#eef7ea", "#cfe8c6", "#3f9a57", "#2b7541", "#e6c98a"),
  FlaskConical: look("sack", "#e9eefb", "#c9d5f3", "#f4f6fc", "#3b4cb8", "#9fb0e6"),
  ShieldCheck: look("bottle", "#e6f4f8", "#bfe1ea", "#0f86a8", "#0b617a", "#d9f0f6"),
  Hammer: look("tools", "#f0f1f6", "#d6d9e6", "#8c93ad", "#5a6080", "#a8713a"),
  Wheat: look("sack", "#fdf5e1", "#f7dfa6", "#f3e3bd", "#b97f14", "#fffaf0"),
  Carrot: look("sack", "#fbf1ea", "#f0d6c4", "#efdccd", "#a25a34", "#fffdf8"),
  Bean: look("sack", "#f7ece6", "#e2c5b6", "#c79f86", "#6b3a22", "#7d4529"),
  Droplet: look("jerrycan", "#fdece4", "#f8c9b1", "#dd5a26", "#a83c14", "#f28a4f"),
  Nut: look("sack", "#fbf2e4", "#efd6ac", "#dcbb85", "#8c5f22", "#c98f4a"),
  Coffee: look("sack", "#f3ebe5", "#d8c1b1", "#b08a70", "#4c2d1c", "#5c3825"),
  Salad: look("basket", "#eaf6e6", "#c5e5bd", "#c89556", "#8a5f2c", "#4fae5b"),
  Package: look("crate", "#f3f1ea", "#dfd8c5", "#cfa468", "#8a6530", "#7bb661"),
};

function look(
  pack: Pack,
  from: string,
  to: string,
  main: string,
  dark: string,
  fill: string,
): Look {
  return { pack, from, to, main, dark, fill };
}

const lookOf = (icon: string) => LOOKS[icon] ?? LOOKS.Package!;

/** The illustration alone, on a see-through background. Fills its box. */
export function PackArt({
  icon,
  title = "",
  className,
}: {
  icon: string;
  title?: string;
  className?: string;
}) {
  const l = lookOf(icon);
  return (
    <svg viewBox="0 0 200 200" className={className} aria-hidden>
      <ellipse cx="100" cy="172" rx="58" ry="8" fill={l.dark} opacity="0.18" />
      {draw(l, icon, title)}
    </svg>
  );
}

/** The illustration on the tint of its category. */
export function ProductArt({
  icon,
  title,
  className,
}: {
  icon: string;
  title?: string;
  className?: string;
}) {
  const l = lookOf(icon);
  return (
    <div
      className={cn("grid aspect-square w-full place-items-center overflow-hidden", className)}
      style={{ background: `radial-gradient(circle at 50% 42%, ${l.from}, ${l.to})` }}
      aria-hidden
    >
      <PackArt icon={icon} title={title} className="size-[86%]" />
    </div>
  );
}

function Badge({ x, y, r, l, icon }: { x: number; y: number; r: number; l: Look; icon: string }) {
  const s = r * 1.15;
  return (
    <>
      <circle cx={x} cy={y} r={r} fill="#fff" />
      <circle cx={x} cy={y} r={r - 3} fill="none" stroke={l.dark} strokeWidth="1.5" />
      <svg x={x - s / 2} y={y - s / 2} width={s} height={s} viewBox="0 0 24 24" color={l.dark}>
        <CategoryIcon name={icon} />
      </svg>
    </>
  );
}

function draw(l: Look, icon: string, title: string) {
  const badge = (x: number, y: number, r: number) => <Badge x={x} y={y} r={r} l={l} icon={icon} />;
  switch (l.pack) {
    case "sack":
      return (
        <>
          {/* What is inside, heaped above the open mouth */}
          <path d="M56 62c6-20 24-30 44-30s38 10 44 30z" fill={l.fill} />
          <g fill={l.dark} opacity="0.28">
            <circle cx="80" cy="50" r="2.6" />
            <circle cx="95" cy="41" r="2.6" />
            <circle cx="112" cy="46" r="2.6" />
            <circle cx="126" cy="54" r="2.6" />
            <circle cx="102" cy="54" r="2.6" />
          </g>
          <path
            d="M48 60c-6 34-10 74-2 104 2 7 8 10 16 10h76c8 0 14-3 16-10 8-30 4-70-2-104z"
            fill={l.main}
          />
          <path
            d="M136 60h16c6 34 10 74 2 104-2 7-8 10-16 10h-14c14-30 18-76 12-114z"
            fill={l.dark}
            opacity="0.16"
          />
          <path d="M44 56h112c4 0 6 3 6 7s-2 8-6 8H44c-4 0-6-4-6-8s2-7 6-7z" fill={l.main} />
          <path
            d="M44 66h112c3 0 5-1 6-3 0 4-2 8-6 8H44c-4 0-6-4-6-8 1 2 3 3 6 3z"
            fill={l.dark}
            opacity="0.35"
          />
          <path
            d="M43 148c36 7 78 7 114 0M42 156c36 7 80 7 116 0"
            stroke={l.dark}
            strokeWidth="3"
            fill="none"
            opacity="0.55"
          />
          {badge(100, 109, 27)}
        </>
      );
    case "pouch":
      return (
        <>
          <path d="M58 34h84l6 128c0 7-5 12-12 12H64c-7 0-12-5-12-12z" fill={l.main} />
          <path
            d="M128 34h14l6 128c0 7-5 12-12 12h-14c8-40 9-96 6-140z"
            fill={l.dark}
            opacity="0.4"
          />
          <path d="M57 28h86v18H57z" fill={l.dark} />
          <path d="M57 37h86" stroke="#fff" strokeWidth="1.5" strokeDasharray="4 4" opacity="0.6" />
          {badge(100, 90, 28)}
          <path d="M66 132h68l1 30H65z" fill="#fff" opacity="0.92" />
          <g fill={l.fill} stroke={l.dark} strokeOpacity="0.35">
            <ellipse cx="82" cy="150" rx="7" ry="4" transform="rotate(-24 82 150)" />
            <ellipse cx="100" cy="146" rx="7" ry="4" transform="rotate(14 100 146)" />
            <ellipse cx="117" cy="151" rx="7" ry="4" transform="rotate(-10 117 151)" />
          </g>
        </>
      );
    case "bottle":
      return (
        <>
          <rect x="84" y="20" width="32" height="20" rx="4" fill={l.dark} />
          <path d="M88 24v12M96 24v12M104 24v12M112 24v12" stroke="#fff" opacity="0.3" />
          <path
            d="M86 40h28v12c0 10 24 14 24 34v76c0 7-5 12-12 12H74c-7 0-12-5-12-12V86c0-20 24-24 24-34z"
            fill={l.main}
          />
          <path
            d="M108 40h6v12c0 10 24 14 24 34v76c0 7-5 12-12 12h-12c8-30 8-70 2-90-4-14-8-20-8-44z"
            fill={l.dark}
            opacity="0.35"
          />
          <rect x="62" y="92" width="76" height="60" fill="#fff" />
          <rect x="62" y="92" width="76" height="7" fill="#f2b33d" />
          {badge(100, 126, 20)}
        </>
      );
    case "jerrycan":
      return (
        <>
          <path
            d="M62 60 84 40h54c8 0 14 6 14 14v108c0 7-5 12-12 12H60c-7 0-12-5-12-12V84c0-10 6-17 14-24z"
            fill={l.main}
          />
          <path
            d="M136 40h2c8 0 14 6 14 14v108c0 7-5 12-12 12h-14c8-40 12-92 10-134z"
            fill={l.dark}
            opacity="0.35"
          />
          <path
            d="M92 52h36c4 0 6 2 6 6v4c0 4-2 6-6 6H86c-5 0-7-5-4-8z"
            fill={l.dark}
            opacity="0.55"
          />
          <g transform="rotate(-42 66 48)">
            <rect x="52" y="36" width="28" height="16" rx="4" fill="#f2b33d" />
          </g>
          <path d="M60 164V96" stroke="#fff" strokeWidth="5" strokeLinecap="round" opacity="0.25" />
          {badge(102, 118, 30)}
        </>
      );
    case "tools":
      return /\bhoe\b/i.test(title) ? (
        <g transform="rotate(24 100 100)">
          <rect x="94" y="30" width="12" height="142" rx="6" fill={l.fill} />
          <path d="M94 36h5v130h-5z" fill="#fff" opacity="0.2" />
          <path d="M88 24h24v20H88z" fill={l.dark} />
          <path d="M92 26c-24 2-46 12-58 34l28 14c4-14 14-24 32-28z" fill={l.main} />
          <path d="m34 60 28 14 2-5-27-14z" fill="#fff" opacity="0.55" />
        </g>
      ) : /cutlass|machete/i.test(title) ? (
        <g transform="rotate(38 100 100)">
          <path d="M90 128V34c0-10 8-18 20-20 6 26 8 72 2 114z" fill={l.main} />
          <path d="M90 128V34c0-6 3-11 7-14v108z" fill="#fff" opacity="0.45" />
          <rect x="88" y="126" width="26" height="54" rx="9" fill={l.fill} />
          <g fill="#fff" opacity="0.7">
            <circle cx="101" cy="140" r="2.5" />
            <circle cx="101" cy="153" r="2.5" />
            <circle cx="101" cy="166" r="2.5" />
          </g>
        </g>
      ) : (
        <>
          <g transform="rotate(-34 100 104)">
            <rect x="95" y="52" width="11" height="124" rx="5" fill={l.fill} />
            <path d="M82 22h36l4 34c0 8-10 14-22 14s-22-6-22-14z" fill={l.main} />
          </g>
          <g transform="rotate(34 100 104)">
            <path d="M92 124V38c0-8 6-14 14-16 5 22 6 66 2 102z" fill={l.dark} />
            <rect x="90" y="122" width="20" height="52" rx="8" fill={l.fill} />
          </g>
        </>
      );
    case "basket":
    case "crate":
      return (
        <>
          <circle cx="72" cy="76" r="22" fill={l.fill} />
          <circle cx="104" cy="64" r="26" fill={l.fill} />
          <circle cx="98" cy="58" r="14" fill="#fff" opacity="0.18" />
          <circle cx="134" cy="78" r="20" fill="#dd4b39" />
          <path
            d="M134 58c-3-6 2-10 6-11"
            stroke="#2b7541"
            strokeWidth="4"
            fill="none"
            strokeLinecap="round"
          />
          <path d="M52 78 40 48l18 12 4-16 12 28z" fill="#2b7541" />
          <path
            d={
              l.pack === "basket"
                ? "M36 90h128l-14 76c-1 5-5 8-10 8H60c-5 0-9-3-10-8z"
                : "M36 90h128v78c0 3-3 6-6 6H42c-3 0-6-3-6-6z"
            }
            fill={l.main}
          />
          <path
            d="M42 112h116M45 132h110M48 152h104"
            stroke={l.dark}
            strokeWidth="4"
            opacity="0.45"
          />
          <path d="M66 90l6 84M134 90l-6 84" stroke={l.dark} strokeWidth="4" opacity="0.3" />
          <rect x="32" y="84" width="136" height="12" rx="6" fill={l.dark} />
        </>
      );
  }
}
