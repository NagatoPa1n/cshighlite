import Link from "next/link";

export default function NotFound() {
  return (
    <div className="center-screen">
      <div className="card narrow">
        <h2>Page not found</h2>
        <p className="muted">That page doesn&apos;t exist.</p>
        <Link href="/matches" className="btn">Go to my matches</Link>
      </div>
    </div>
  );
}
