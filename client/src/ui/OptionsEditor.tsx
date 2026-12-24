import { REWARD_DEFS } from '@mm/game-core';
import type { RewardKey } from '@mm/game-core';

export interface GameOptions {
  shortGame: boolean;
  rewardKeys: RewardKey[];
}

/** Shared optional-rules editor (host in the online lobby, and the pass & play setup). */
export function OptionsEditor({
  options,
  onChange,
  disabled = false,
}: {
  options: GameOptions;
  onChange: (next: GameOptions) => void;
  disabled?: boolean;
}) {
  const toggleReward = (key: RewardKey): void => {
    const has = options.rewardKeys.includes(key);
    onChange({
      ...options,
      rewardKeys: has ? options.rewardKeys.filter((k) => k !== key) : [...options.rewardKeys, key],
    });
  };
  return (
    <div className="options-editor">
      <label className="toggle">
        <input
          type="checkbox"
          checked={options.shortGame}
          disabled={disabled}
          onChange={(e) => onChange({ ...options, shortGame: e.target.checked })}
        />
        <span>
          <b>Short game</b> — reach the treasure chest at 80 with 2–4 players
          <small>5 players already use 80 and 6 players use 70.</small>
        </span>
      </label>
      <fieldset className="reward-fieldset" disabled={disabled}>
        <legend>
          Reward rules <small>+100g each · sole leader only · ties score nothing</small>
        </legend>
        {REWARD_DEFS.map((r) => (
          <label key={r.key} className="toggle toggle-small">
            <input type="checkbox" checked={options.rewardKeys.includes(r.key)} onChange={() => toggleReward(r.key)} />
            <span>
              <b>{r.label}</b>
              <small>{r.help}</small>
            </span>
          </label>
        ))}
      </fieldset>
    </div>
  );
}
