import { createElement } from 'react';
import { ICONS, type IconName } from '../lib/icons';

type Props = { name: IconName; className?: string; label?: string };

/** A line icon in the text colour, like the walk figure on the boards. Never emoji. */
export function Icon({ name, className, label }: Props) {
  const cls = className ? `icon ${className}` : 'icon';
  const shapes = ICONS[name].map(([tag, attrs], i) => createElement(tag, { key: i, ...attrs }));
  if (!label) {
    return (
      <svg className={cls} viewBox="0 0 24 24" focusable="false" aria-hidden="true">
        {shapes}
      </svg>
    );
  }
  return (
    <svg className={cls} viewBox="0 0 24 24" focusable="false" role="img" aria-label={label}>
      <title>{label}</title>
      {shapes}
    </svg>
  );
}
