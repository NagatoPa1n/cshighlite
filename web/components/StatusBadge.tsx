export default function StatusBadge({ label, tone }: { label: string; tone: string }) {
  return (
    <span className={`badge badge-${tone}`}>
      {tone === "busy" && <span className="dot-pulse" />}
      {label}
    </span>
  );
}
