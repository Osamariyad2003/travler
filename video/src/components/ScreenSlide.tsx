import React from "react";
import { AbsoluteFill, Img, spring, useCurrentFrame, useVideoConfig, staticFile } from "remotion";

interface ScreenSlideProps {
  imageSrc: string;
  title: string;
  description: string;
}

export const ScreenSlide: React.FC<ScreenSlideProps> = ({ imageSrc, title, description }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const opacity = spring({ frame, fps, config: { damping: 20 } });
  const scale = 1 + frame * 0.00015;

  const textOpacity = spring({ frame: frame - 15, fps, config: { damping: 20 } });
  const textY = spring({ frame: frame - 10, fps, config: { damping: 15, stiffness: 80 } });

  return (
    <AbsoluteFill style={{ backgroundColor: "#1a0f0a" }}>
      <Img
        src={staticFile(imageSrc)}
        style={{
          width: "100%",
          height: "100%",
          objectFit: "cover",
          opacity,
          transform: `scale(${scale})`,
        }}
      />
      <div
        style={{
          position: "absolute",
          bottom: 0,
          left: 0,
          right: 0,
          padding: "60px 48px 36px",
          background: "linear-gradient(transparent, rgba(26, 15, 10, 0.92))",
          opacity: textOpacity,
          transform: `translateY(${(1 - textY) * 20}px)`,
        }}
      >
        <h2
          style={{
            color: "#fff",
            fontSize: 34,
            fontWeight: 700,
            fontFamily: "'Georgia', serif",
            margin: 0,
            lineHeight: 1.2,
          }}
        >
          {title}
        </h2>
        <p
          style={{
            color: "rgba(255,255,255,0.8)",
            fontSize: 18,
            fontFamily: "'Helvetica Neue', sans-serif",
            margin: "8px 0 0",
            lineHeight: 1.4,
          }}
        >
          {description}
        </p>
      </div>
    </AbsoluteFill>
  );
};
