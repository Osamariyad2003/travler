import React from "react";
import { AbsoluteFill, spring, useCurrentFrame, useVideoConfig } from "remotion";

interface TitleCardProps {
  projectName: string;
  tagline: string;
}

export const TitleCard: React.FC<TitleCardProps> = ({ projectName, tagline }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const logoScale = spring({ frame: frame - 5, fps, config: { damping: 12, stiffness: 80 } });
  const taglineOpacity = spring({ frame: frame - 25, fps, config: { damping: 20 } });
  const taglineY = spring({ frame: frame - 20, fps, config: { damping: 15 } });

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
          display: "flex",
          alignItems: "center",
          gap: 16,
          transform: `scale(${logoScale})`,
        }}
      >
        <div
          style={{
            width: 48,
            height: 48,
            borderRadius: "50%",
            background: "#FF7F5C",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <svg width="24" height="24" viewBox="0 0 24 24" fill="none">
            <path
              d="M12 2C8.13 2 5 5.13 5 9c0 5.25 7 13 7 13s7-7.75 7-13c0-3.87-3.13-7-7-7zm0 9.5a2.5 2.5 0 110-5 2.5 2.5 0 010 5z"
              fill="#fff"
            />
          </svg>
        </div>
        <h1
          style={{
            color: "#fff",
            fontSize: 64,
            fontFamily: "'Georgia', serif",
            fontWeight: 700,
            margin: 0,
          }}
        >
          {projectName}
        </h1>
      </div>

      <p
        style={{
          color: "rgba(255,255,255,0.7)",
          fontSize: 22,
          fontFamily: "'Helvetica Neue', sans-serif",
          marginTop: 20,
          opacity: taglineOpacity,
          transform: `translateY(${(1 - taglineY) * 15}px)`,
        }}
      >
        {tagline}
      </p>
    </AbsoluteFill>
  );
};
