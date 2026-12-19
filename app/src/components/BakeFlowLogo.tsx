interface BakeFlowLogoProps {
  size?: "sm" | "md" | "lg";
  showWordmark?: boolean;
  inverted?: boolean;
}

const SIZES = {
  sm: { icon: 30, font: "1.15rem" },
  md: { icon: 38, font: "1.35rem" },
  lg: { icon: 52, font: "1.85rem" },
};

export function BakeFlowLogo({
  size = "md",
  showWordmark = true,
  inverted = false,
}: BakeFlowLogoProps) {
  const { icon, font } = SIZES[size];

  return (
    <span
      className="bf-logo"
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: size === "lg" ? "12px" : "9px",
        lineHeight: 1,
      }}
    >
      <svg
        className="bf-mascot-svg"
        width={icon}
        height={icon}
        viewBox="0 0 64 64"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
        style={{ flexShrink: 0 }}
      >
        <rect width="64" height="64" rx="16" fill="#FFF8F1" />
        <rect x="3" y="3" width="58" height="58" rx="13" stroke="#59664F" strokeWidth="2.5" />
        <path
          d="M21 18H34.5C40 18 43.5 21 43.5 25.5C43.5 28.8 41.3 31 38.3 31.8C42 32.6 44.5 35.3 44.5 39C44.5 44 40.5 47 34.5 47H21V18Z"
          stroke="#49302B"
          strokeWidth="3.2"
          strokeLinejoin="round"
        />
        <path d="M21 32H35" stroke="#D98D89" strokeWidth="3" strokeLinecap="round" />
        <circle cx="48" cy="17" r="4.5" fill="#D98D89" />
      </svg>

      {showWordmark && (
        <span
          style={{
            fontFamily: "var(--bf-font-display)",
            fontWeight: 700,
            fontSize: font,
            letterSpacing: "-0.02em",
            color: inverted ? "#FFFFFF" : "#49302B",
          }}
        >
          Bake
          <span style={{ color: inverted ? "#FCE4E8" : "#D98D89" }}>Flow</span>
        </span>
      )}
    </span>
  );
}
