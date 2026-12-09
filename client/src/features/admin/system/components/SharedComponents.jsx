import React from 'react';
import { ToggleSwitch, InputField } from '../../../../components/shared/forms';

export { ToggleSwitch };

export const SettingInput = ({
  label,
  name,
  value,
  onChange,
  placeholder,
  type = 'text',
  icon = null,
  description = null,
  min = null,
  max = null,
  ...rest
}) => {
  return (
    <InputField
      label={label}
      name={name}
      value={value}
      onChange={onChange}
      placeholder={placeholder}
      type={type}
      prefixIcon={icon}
      helperText={description}
      min={min ?? undefined}
      max={max ?? undefined}
      {...rest}
    />
  );
};
