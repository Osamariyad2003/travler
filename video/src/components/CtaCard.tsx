import React from "react";
import { AbsoluteFill, spring, useCurrentFrame, useVideoConfig } from "remotion";

interface CtaCardProps {
  url: string;
  text: string;
}

export const CtaCard: React.FC<CtaCardProps> = ({ url, text }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const scale = spring({ frame: frame - 5, fps, config: { damping: 12 } });
  const urlOpacity = spring({ frame: frame - 30, fps, config: { damping: 20 } });

  return (
    <AbsoluteFill
      style={{
        backgroundColor: "#1a0f0a",
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <div
        style={{
          transform: `scale(${scale})`,
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          gap: 24,
        }}
      >
        <h2
          style={{
            color: "#fff",
            fontSize: 48,
            fontFamily: "'Georgia', serif",
            fontWeight: 700,
            margin: 0,
          }}
        >
          {text}
        </h2>

        <div
          style={{
            padding: "16px 48px",
            borderRadius: 50,
            backgroundColor: "#FF7F5C",
            color: "#fff",
            fontSize: 24,
            fontFamily: "'Helvetica Neue', sans-serif",
            fontWeight: 600,
          }}
        >
          Start Planning
        </div>
      </div>

      <p
        style={{
          color: "rgba(255,255,255,0.5)",
          fontSize: 18,
          fontFamily: "'Helvetica Neue', sans-serif",
          marginTop: 32,
          opacity: urlOpacity,
        }}
      >
        {url}
      </p>
    </AbsoluteFill>
  );
};
