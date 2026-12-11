import { Icon } from './Icon';

/** The close button of every view: a round X in the top right corner. */
export function CloseButton({ onClick }: { onClick: () => void }) {
  return (
    <button type="button" className="pill round close-button" onClick={onClick}>
      <Icon name="x" label="Lukk" />
    </button>
  );
}
