import React from "react";
import { AbsoluteFill, Sequence } from "remotion";
import { TransitionSeries } from "@remotion/transitions";
import { fade } from "@remotion/transitions/fade";
import { slide } from "@remotion/transitions/slide";
import { springTiming } from "@remotion/transitions";
import { ScreenSlide } from "./components/ScreenSlide";
import { ProgressBar } from "./components/ProgressBar";
import { TitleCard } from "./components/TitleCard";
import { CtaCard } from "./components/CtaCard";
import { ScreenConfig, FPS, PROJECT_NAME } from "./config";

function getTransition(type: string) {
  switch (type) {
    case "slide-left":
      return slide({ direction: "from-right" });
    case "slide-right":
      return slide({ direction: "from-left" });
    case "slide-up":
      return slide({ direction: "from-bottom" });
    default:
      return fade();
  }
}

interface WalkthroughProps {
  screens: ScreenConfig[];
}

export const WalkthroughComposition: React.FC<WalkthroughProps> = ({ screens }) => {
  const TRANSITION_FRAMES = 15;
  const INTRO_FRAMES = 150;
  const OUTRO_FRAMES = 150;

  let cumulativeFrame = INTRO_FRAMES - TRANSITION_FRAMES;
  const screenStartFrames = screens.map((s) => {
    const start = cumulativeFrame;
    cumulativeFrame += s.durationSeconds * FPS - TRANSITION_FRAMES;
    return start;
  });

  return (
    <AbsoluteFill style={{ backgroundColor: "#1a0f0a" }}>
      <TransitionSeries>
        {/* Intro title card */}
        <TransitionSeries.Sequence durationInFrames={INTRO_FRAMES}>
          <TitleCard
            projectName="Traveler"
            tagline="Travel further on a smaller budget"
          />
        </TransitionSeries.Sequence>

        <TransitionSeries.Transition
          presentation={fade()}
          timing={springTiming({ config: { damping: 20 }, durationInFrames: TRANSITION_FRAMES })}
        />

        {/* Screen sequences with transitions */}
        {screens.map((screen, i) => (
          <React.Fragment key={screen.id}>
            <TransitionSeries.Sequence durationInFrames={screen.durationSeconds * FPS}>
              <ScreenSlide
                imageSrc={screen.imagePath}
                title={screen.title}
                description={screen.description}
              />
            </TransitionSeries.Sequence>
            {i < screens.length - 1 && (
              <TransitionSeries.Transition
                presentation={getTransition(screens[i + 1].transition)}
                timing={springTiming({
                  config: { damping: 20 },
                  durationInFrames: TRANSITION_FRAMES,
                })}
              />
            )}
          </React.Fragment>
        ))}

        <TransitionSeries.Transition
          presentation={fade()}
          timing={springTiming({ config: { damping: 20 }, durationInFrames: TRANSITION_FRAMES })}
        />

        {/* Outro CTA card */}
        <TransitionSeries.Sequence durationInFrames={OUTRO_FRAMES}>
          <CtaCard url="Open source on GitHub" text="Plan your next trip" />
        </TransitionSeries.Sequence>
      </TransitionSeries>

      {/* Progress bar overlay — visible during screen sequences */}
      {screens.map((screen, i) => (
        <Sequence
          key={`progress-${screen.id}`}
          from={screenStartFrames[i]}
          durationInFrames={screen.durationSeconds * FPS}
        >
          <ProgressBar current={i} total={screens.length} />
        </Sequence>
      ))}
    </AbsoluteFill>
  );
};
