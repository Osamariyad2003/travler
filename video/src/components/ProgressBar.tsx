import React from "react";

interface ProgressBarProps {
  current: number;
  total: number;
}

export const ProgressBar: React.FC<ProgressBarProps> = ({ current, total }) => {
  return (
    <div
      style={{
        position: "absolute",
        top: 20,
        right: 24,
        display: "flex",
        gap: 6,
        zIndex: 10,
      }}
    >
      {Array.from({ length: total }, (_, i) => (
        <div
          key={i}
          style={{
            width: i === current ? 28 : 10,
            height: 4,
            borderRadius: 2,
            backgroundColor: i === current ? "#FF7F5C" : "rgba(255,255,255,0.4)",
            transition: "width 0.3s",
          }}
        />
      ))}
    </div>
  );
};
