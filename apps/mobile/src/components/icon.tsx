import { shapePaint, type IconData } from '@area/shared';
import Svg, { Circle, Path } from 'react-native-svg';

// Draws a shared icon (@area/shared svg/) in `color`; decorative, hidden from screen readers.
export function Icon({
  icon: { viewBox, strokeWidth, shapes },
  height,
  color,
}: {
  icon: IconData;
  height: number;
  color: string;
}) {
  return (
    <Svg
      accessible={false}
      importantForAccessibility="no-hide-descendants"
      width={(height * viewBox.width) / viewBox.height}
      height={height}
      viewBox={`0 0 ${viewBox.width} ${viewBox.height}`}
      strokeWidth={strokeWidth}
    >
      {shapes.map((shape, i) => {
        const paint = shapePaint(shape, color);
        return shape.kind === 'circle' ? (
          <Circle key={i} cx={shape.cx} cy={shape.cy} r={shape.r} {...paint} />
        ) : (
          <Path key={i} d={shape.d} {...paint} />
        );
      })}
    </Svg>
  );
}
