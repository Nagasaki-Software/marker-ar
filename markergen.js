// ARマーカー（ArUco 4x4、ID 0）を描いたキャンバスを作る。index.html と marker.html の両方で使う
export const MARKER_ID = 0;

export function markerCanvas(cv, px) {
  const dict = cv.getPredefinedDictionary(cv.DICT_4X4_50);
  const m = new cv.Mat();
  cv.generateImageMarker(dict, MARKER_ID, 6, m, 1); // 4x4の模様＋黒枠1マス＝6x6マス、1マス1画素
  const small = document.createElement('canvas');
  small.width = small.height = 6;
  cv.imshow(small, m);
  m.delete();
  const c = document.createElement('canvas');
  c.width = c.height = px;
  const ctx = c.getContext('2d');
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(small, 0, 0, px, px);
  return c;
}
