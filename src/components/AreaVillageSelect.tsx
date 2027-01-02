import { useMemo } from 'react';
import {
  formatAreaValue,
  OTHER_VILLAGE_OPTION,
  parseAreaValue,
  SERVICE_CENTERS,
} from '../data/services';

interface AreaVillageSelectProps {
  idPrefix: string;
  value: string;
  onChange: (nextArea: string) => void;
  selectClassName?: string;
  labelClassName?: string;
  showLabels?: boolean;
  layout?: 'row' | 'stack';
}

export function AreaVillageSelect({
  idPrefix,
  value,
  onChange,
  selectClassName = 'w-full min-w-0 h-11 px-3 bg-[#F6F9FD] border border-[#D4D0C7] rounded-xl text-sm text-[#0B2545] focus:bg-white focus:border-[#0A58CA] cursor-pointer box-border',
  labelClassName = 'block text-xs font-medium text-[#475B75] mb-1',
  showLabels = true,
  layout = 'row',
}: AreaVillageSelectProps) {
  const { centerId, village } = useMemo(() => parseAreaValue(value), [value]);

  const gharbiaCenters = useMemo(
    () => SERVICE_CENTERS.filter((c) => c.governorate === 'الغربية'),
    []
  );
  const dakahliaCenters = useMemo(
    () => SERVICE_CENTERS.filter((c) => c.governorate === 'الدقهلية'),
    []
  );
  const otherCenters = useMemo(
    () => SERVICE_CENTERS.filter((c) => c.governorate === 'أخرى'),
    []
  );

  const activeCenter = useMemo(
    () => SERVICE_CENTERS.find((c) => c.id === centerId) ?? SERVICE_CENTERS[0],
    [centerId]
  );

  const handleCenterChange = (nextCenterId: string) => {
    onChange(formatAreaValue(nextCenterId, ''));
  };

  const handleVillageChange = (nextVillage: string) => {
    onChange(formatAreaValue(activeCenter.id, nextVillage));
  };

  const containerClass =
    layout === 'row'
      ? 'grid grid-cols-1 sm:grid-cols-2 gap-3 w-full min-w-0'
      : 'grid grid-cols-1 gap-2.5 w-full min-w-0';

  return (
    <div className={containerClass}>
      <div className="min-w-0">
        {showLabels && (
          <label htmlFor={`${idPrefix}-center`} className={labelClassName}>
            المحافظة / المركز
          </label>
        )}
        <select
          id={`${idPrefix}-center`}
          value={activeCenter.id}
          onChange={(e) => handleCenterChange(e.target.value)}
          className={selectClassName}
          aria-label="المحافظة والمركز"
        >
          <optgroup label="محافظة الغربية">
            {gharbiaCenters.map((c) => (
              <option key={c.id} value={c.id}>
                {c.label}
              </option>
            ))}
          </optgroup>
          <optgroup label="محافظة الدقهلية">
            {dakahliaCenters.map((c) => (
              <option key={c.id} value={c.id}>
                {c.label}
              </option>
            ))}
          </optgroup>
          {otherCenters.map((c) => (
            <option key={c.id} value={c.id}>
              {c.label}
            </option>
          ))}
        </select>
      </div>

      {activeCenter.villages.length > 0 && (
        <div className="min-w-0">
          {showLabels && (
            <label htmlFor={`${idPrefix}-village`} className={labelClassName}>
              المدينة / القرية (مركز {activeCenter.name})
            </label>
          )}
          <select
            id={`${idPrefix}-village`}
            value={village || activeCenter.villages[0]}
            onChange={(e) => handleVillageChange(e.target.value)}
            className={selectClassName}
            aria-label={`القرية أو المنطقة التابعة لمركز ${activeCenter.name}`}
          >
            {activeCenter.villages.map((v) => (
              <option key={v} value={v}>
                {v}
              </option>
            ))}
            <option value={OTHER_VILLAGE_OPTION}>{OTHER_VILLAGE_OPTION}</option>
          </select>
        </div>
      )}
    </div>
  );
}
