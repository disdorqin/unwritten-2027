import { SRGBColorSpace, TextureLoader } from 'three';

export const GOAL_B_WEIYANG_WINDOW_SKY_URL =
  '/images/goal-world/B/weiyang/skybox-space/skybox-space-band-2048.png';

/** Load the shared, downsampled Kenney panorama for injection into the bridge window. */
export async function loadGoalBWeiyangWindowSky(
  loader: Pick<TextureLoader, 'loadAsync'> = new TextureLoader(),
  url = GOAL_B_WEIYANG_WINDOW_SKY_URL,
) {
  const texture = await loader.loadAsync(url);
  texture.colorSpace = SRGBColorSpace;
  texture.name = 'goal-b-weiyang-kenney-space-band-window';
  return texture;
}
