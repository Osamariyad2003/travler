import screensData from "../screens.json";

export interface ScreenConfig {
  id: string;
  title: string;
  description: string;
  imagePath: string;
  durationSeconds: number;
  transition: string;
  zoomTarget: { x: number; y: number; width: number; height: number; delay: number } | null;
}

export const screens: ScreenConfig[] = screensData.screens;
export const FPS = screensData.fps;
export const WIDTH = screensData.width;
export const HEIGHT = screensData.height;
export const PROJECT_NAME = screensData.projectName;

const TRANSITION_FRAMES = 15;

export const totalDurationInFrames = screens.reduce(
  (sum, s) => sum + s.durationSeconds * FPS,
  0,
) - (screens.length - 1) * TRANSITION_FRAMES + 150 + 150; // intro + outro
