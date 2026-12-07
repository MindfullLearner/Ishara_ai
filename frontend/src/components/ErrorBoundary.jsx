import { Component } from "react";

export default class ErrorBoundary extends Component {
  state = { hasError: false };

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  componentDidCatch(error, info) {
    console.error("ISHARA AI UI error:", error, info);
  }

  render() {
    if (!this.state.hasError) return this.props.children;
    return (
      <div
        role="alert"
        style={{
          minHeight: "100vh",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          gap: "1rem",
          padding: "2rem",
          textAlign: "center",
          fontFamily: "system-ui, sans-serif",
        }}
      >
        <h1 style={{ fontSize: "1.5rem" }}>Something went wrong</h1>
        <p style={{ maxWidth: "32rem", opacity: 0.75 }}>
          The page hit an unexpected error. Reload to continue. If it keeps
          happening, please contact support.
        </p>
        <button
          type="button"
          onClick={() => window.location.reload()}
          style={{
            padding: "0.65rem 1.25rem",
            borderRadius: "0.5rem",
            border: "none",
            background: "#0b84b4",
            color: "#fff",
            fontSize: "1rem",
            cursor: "pointer",
          }}
        >
          Reload page
        </button>
      </div>
    );
  }
}
