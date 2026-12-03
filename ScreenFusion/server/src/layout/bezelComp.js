/**
 * Places ordered devices side by side on one virtual canvas.
 * The bezel gap is counted as part of the canvas so the video is not distorted
 * ("looking through a window").
 */
export function bezelComp(ordered, bezelDp = 8) {
  const virtualHeight = Math.max(0, ...ordered.map((d) => d.screen.height));
  let x = 0;
  const tiles = ordered.map((d) => {
    const tile = {
      deviceId: d.id,
      slot: d.slot ?? null,
      offsetX: x,
      offsetY: (virtualHeight - d.screen.height) / 2,
      width: d.screen.width,
      height: d.screen.height,
    };
    x += d.screen.width + bezelDp;
    return tile;
  });
  const virtualWidth = ordered.length ? x - bezelDp : 0;
  return { virtualWidth, virtualHeight, tiles };
}
