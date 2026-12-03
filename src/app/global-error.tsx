"use client";

/**
 * Root error boundary — rendered when the root layout itself fails.
 * Minimal, self-contained HTML shell (no fonts/globals assumed).
 */
export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <html lang="en">
      <body
        style={{
          fontFamily: "system-ui, sans-serif",
          background: "#0b0d10",
          color: "#f3f5f7",
          display: "flex",
          minHeight: "100vh",
          alignItems: "center",
          justifyContent: "center",
          margin: 0,
        }}
      >
        <div style={{ textAlign: "center", maxWidth: 420, padding: 24 }}>
          <h1 style={{ fontSize: 18, marginBottom: 8 }}>Application error</h1>
          <p style={{ fontSize: 14, color: "#98a4b3", lineHeight: 1.6 }}>
            The application failed to start rendering. This has been logged.{" "}
            {error.digest ? `Reference: ${error.digest}` : null}
          </p>
          <button
            onClick={reset}
            style={{
              marginTop: 16,
              padding: "8px 16px",
              borderRadius: 8,
              background: "#65d6ac",
              color: "#07130e",
              fontWeight: 600,
              cursor: "pointer",
              border: "none",
            }}
          >
            Try again
          </button>
        </div>
      </body>
    </html>
  );
}
