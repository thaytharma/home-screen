import qrcode from 'qrcode-generator';

export type QrShape = {
  /** Modules per side. */
  size: number;
  /** Data modules as [row, col], without the corner markers and the middle. */
  dots: [number, number][];
  /** Top-left corner of the three corner markers (7×7 each). */
  eyes: [number, number][];
  /** The empty square in the middle for the pin: first module and side length. */
  hole: { start: number; side: number };
};

/**
 * The modules of a QR code, split so it can be drawn with round dots and its own
 * corner markers. Level H fixes up to 30 % damage, so the middle can hold a pin.
 */
export function qrShape(text: string): QrShape {
  const code = qrcode(0, 'H');
  code.addData(text);
  code.make();
  const size = code.getModuleCount();
  // About a fifth of the side, odd so it sits in the exact middle.
  let side = Math.round(size * 0.22);
  if (side % 2 === 0) side += 1;
  const start = (size - side) / 2;
  const inEye = (r: number, c: number) =>
    (r < 7 || r >= size - 7) && (c < 7 || c >= size - 7) && !(r >= size - 7 && c >= size - 7);
  const inHole = (r: number, c: number) => r >= start && r < start + side && c >= start && c < start + side;
  const dots: [number, number][] = [];
  for (let r = 0; r < size; r++)
    for (let c = 0; c < size; c++) if (code.isDark(r, c) && !inEye(r, c) && !inHole(r, c)) dots.push([r, c]);
  return {
    size,
    dots,
    eyes: [
      [0, 0],
      [0, size - 7],
      [size - 7, 0],
    ],
    hole: { start, side },
  };
}
