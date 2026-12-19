import { BakeFlowLogo } from "./BakeFlowLogo.tsx";

interface BakeryLoaderProps {
  label?: string;
}

export function BakeryLoader({ label = "Baking something sweet..." }: BakeryLoaderProps) {
  return (
    <div
      className="bf-card bf-fade-up"
      role="status"
      aria-live="polite"
      style={{
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        gap: "12px",
        padding: "36px 20px",
        textAlign: "center",
      }}
    >
      <div className="bf-anim-float">
        <BakeFlowLogo size="lg" showWordmark={false} />
      </div>
      <p className="bf-hint" style={{ margin: 0, fontWeight: 600 }}>
        {label}
      </p>
    </div>
  );
}
