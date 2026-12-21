import React from 'react';

export type SkeletonVariant = 'text' | 'circular' | 'rectangular';

export interface SkeletonProps extends React.HTMLAttributes<HTMLDivElement> {
  variant?: SkeletonVariant;
  width?: string | number;
  height?: string | number;
  lines?: number;
}

const VARIANT_CLASSES: Record<SkeletonVariant, string> = {
  text: 'h-4 rounded-md',
  circular: 'rounded-full',
  rectangular: 'rounded-xl',
};

export const Skeleton: React.FC<SkeletonProps> = ({
  variant = 'rectangular',
  width,
  height,
  lines = 1,
  className = '',
  style,
  ...props
}) => {
  const inlineStyle: React.CSSProperties = {
    width,
    height,
    ...style,
  };

  if (variant === 'text' && lines > 1) {
    return (
      <div className="flex flex-col gap-2" aria-hidden="true" {...props}>
        {Array.from({ length: lines }).map((_, index) => (
          <div
            key={index}
            style={{
              ...inlineStyle,
              width: index === lines - 1 && !width ? '75%' : width,
            }}
            className={[
              'animate-pulse bg-slate-200/80',
              VARIANT_CLASSES.text,
              className,
            ]
              .filter(Boolean)
              .join(' ')}
          />
        ))}
      </div>
    );
  }

  return (
    <div
      aria-hidden="true"
      style={inlineStyle}
      className={[
        'animate-pulse bg-slate-200/80',
        VARIANT_CLASSES[variant],
        className,
      ]
        .filter(Boolean)
        .join(' ')}
      {...props}
    />
  );
};
