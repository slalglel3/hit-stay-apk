import type { CSSProperties, ReactNode } from 'react';

interface IconBoxProps {
  size: number;
  className?: string;
  color?: string;
  style?: CSSProperties;
  children: ReactNode;
}

/**
 * Fixed-size Flexbox wrapper preventing inline SVG/icon blow-up on mobile WebViews.
 */
export function IconBox({
  size,
  className = '',
  color,
  style,
  children,
}: IconBoxProps) {
  const px = `${size}px`;
  return (
    <span
      className={className ? `icon-box ${className}` : 'icon-box'}
      style={{
        width: px,
        height: px,
        minWidth: px,
        minHeight: px,
        color,
        ...style,
      }}
    >
      {children}
    </span>
  );
}
