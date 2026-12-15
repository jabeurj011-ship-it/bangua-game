function canCreateWebGLContext() {
  try {
    const canvas = document.createElement("canvas");
    return Boolean(
      canvas.getContext("webgl2", { powerPreference: "low-power" }) ||
      canvas.getContext("webgl", { powerPreference: "low-power" })
    );
  } catch (_) {
    return false;
  }
}

/**
 * Conservative graphics defaults for phones. The user can still override
 * the suggested profile in a future settings screen.
 */
export function getMobilePerformanceProfile() {
  const memory = Number(navigator.deviceMemory) || 0;
  const cores = Number(navigator.hardwareConcurrency) || 0;
  const smallScreen = Math.min(window.innerWidth || 0, window.innerHeight || 0) < 600;
  const webgl = canCreateWebGLContext();

  let quality = "medium";
  if (!webgl || (memory && memory <= 2) || (cores && cores <= 4)) {
    quality = "low";
  } else if (memory >= 8 && cores >= 8) {
    quality = "high";
  }

  const settings = {
    low: { pixelRatioCap: 1, shadows: false, particles: 30, antialias: false },
    medium: { pixelRatioCap: 1.35, shadows: false, particles: 70, antialias: false },
    high: { pixelRatioCap: 1.75, shadows: true, particles: 120, antialias: true }
  };

  return {
    quality,
    webgl,
    memoryGb: memory || null,
    cores: cores || null,
    compactLayout: smallScreen,
    ...settings[quality]
  };
}
