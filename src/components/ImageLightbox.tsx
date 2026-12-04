import React, { useEffect } from "react";

interface ImageLightboxProps {
  src: string | null;
  name?: string;
  onClose: () => void;
}

export const ImageLightbox: React.FC<ImageLightboxProps> = ({ src, name = "Preview", onClose }) => {
  useEffect(() => {
    if (!src) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [src, onClose]);

  if (!src) return null;

  return (
    <div
      className="settings-overlay"
      style={{ alignItems: "center", cursor: "zoom-out" }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 8, maxWidth: "94%", maxHeight: "90vh", cursor: "default" }}>
        <img
          src={src}
          alt={name}
          style={{
            maxWidth: "100%",
            maxHeight: "80vh",
            borderRadius: 14,
            border: "1px solid rgba(255,255,255,0.16)",
            boxShadow: "0 20px 54px rgba(0,0,0,0.45)",
            objectFit: "contain",
          }}
        />
        <span className="status-pill">{name}</span>
      </div>
    </div>
  );
};
