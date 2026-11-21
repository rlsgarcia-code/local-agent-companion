const INSTALLED_GAME_STUDIO_GUIDANCE = `Installed Game Studio capability: game_create accepts exactly one root field named document. Its engine must be phaser, babylon, godot or unity. For a 3D browser game use babylon; Phaser is 2D, while Three.js, React Three Fiber, WebGL and WebGPU are libraries or rendering APIs, not engine values. When the requirements already imply a 3D browser game, resolve this internal adapter choice without asking the user to confirm it.`;

export function withDesktopHostCapabilities(request: string): string {
  return `${request}\n\n${INSTALLED_GAME_STUDIO_GUIDANCE}`;
}
