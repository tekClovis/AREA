import { shapePaint, type IconData } from '@area/shared';

// Draws a shared icon (@area/shared svg/) in the current text colour. Decorative unless
// given a label.
export function Icon({
  icon: { viewBox, strokeWidth, shapes },
  height,
  label,
}: {
  icon: IconData;
  height: number;
  label?: string;
}) {
  return (
    <svg
      {...(label === undefined
        ? { 'aria-hidden': true }
        : { role: 'img', 'aria-label': label })}
      width={(height * viewBox.width) / viewBox.height}
      height={height}
      viewBox={`0 0 ${viewBox.width} ${viewBox.height}`}
      strokeWidth={strokeWidth}
      // Block, not inline: an inline svg sits on the text baseline, off its box's centre.
      style={{ display: 'block' }}
    >
      {shapes.map((shape, i) => {
        const paint = shapePaint(shape, 'currentColor');
        return shape.kind === 'circle' ? (
          <circle key={i} cx={shape.cx} cy={shape.cy} r={shape.r} {...paint} />
        ) : (
          <path key={i} d={shape.d} {...paint} />
        );
      })}
    </svg>
  );
}
