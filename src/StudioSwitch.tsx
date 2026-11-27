type Props = {
  label: string;
  on: boolean;
  onChange: (on: boolean) => void;
  disabled?: boolean;
  showLabel?: boolean;
  keepOpen?: boolean;
};

export function StudioSwitch({ label, on, onChange, disabled, showLabel, keepOpen }: Props) {
  return (
    <button
      type="button"
      role="switch"
      aria-label={showLabel ? undefined : label}
      aria-checked={on}
      data-tip=""
      data-keep-open={keepOpen || undefined}
      className={'studio-switch' + (showLabel ? ' labelled' : '')}
      disabled={disabled}
      onClick={() => onChange(!on)}
    >
      {showLabel && <span className="studio-switch-label">{label}</span>}
      <span className="studio-switch-track" aria-hidden="true">
        <span className="studio-switch-thumb" />
      </span>
    </button>
  );
}
