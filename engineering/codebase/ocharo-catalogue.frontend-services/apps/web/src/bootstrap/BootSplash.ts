/** The first-load splash's wordmark, shared by the mounted `SplashScreen` and its static twin in `index.html`. */
export const SplashLogo = {
  ink: `${import.meta.env.BASE_URL}brand/ocharo-wordmark-ink.svg`,
  reverse: `${import.meta.env.BASE_URL}brand/ocharo-wordmark-reverse.svg`,
  width: 240,
  height: 90,
} as const;

/** The boot stages the splash bar counts: the shell mounting, the session settling and the first place resolving. */
export const BootStageCount = 3;
