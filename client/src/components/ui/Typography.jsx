import React from 'react';

const VARIANT_CLASSES = {
  pageTitle: 'text-[20px] sm:text-[22px] lg:text-[24px] leading-tight font-semibold text-neutral-900 tracking-tight',
  sectionTitle: 'text-[18px] lg:text-[20px] leading-snug font-semibold text-neutral-900 tracking-tight',
  subheading: 'text-base leading-snug font-semibold text-neutral-800',
  cardTitle: 'text-sm leading-snug font-semibold text-neutral-900',
  body: 'text-sm leading-relaxed font-normal text-neutral-700',
  secondary: 'text-xs sm:text-[13px] leading-normal font-normal text-neutral-500',
  label: 'text-[13px] leading-normal font-medium text-neutral-700',
  helper: 'text-xs leading-normal font-normal text-neutral-500',
  error: 'text-xs leading-normal font-medium text-danger',
  statValue: 'text-[22px] sm:text-[24px] lg:text-[26px] leading-tight font-semibold text-neutral-900 tabular-nums',
};

const DEFAULT_ELEMENTS = {
  pageTitle: 'h1',
  sectionTitle: 'h2',
  subheading: 'h3',
  cardTitle: 'h3',
  body: 'p',
  secondary: 'p',
  label: 'label',
  helper: 'p',
  error: 'p',
  statValue: 'div',
};

export const Typography = ({ variant = 'body', as, className = '', children, ...props }) => {
  const Component = as || DEFAULT_ELEMENTS[variant] || 'p';
  const variantClass = VARIANT_CLASSES[variant] || VARIANT_CLASSES.body;
  return (
    <Component className={`${variantClass} ${className}`.trim()} {...props}>
      {children}
    </Component>
  );
};

export const PageTitle = (props) => <Typography variant="pageTitle" {...props} />;
export const SectionTitle = (props) => <Typography variant="sectionTitle" {...props} />;
export const CardTitle = (props) => <Typography variant="cardTitle" {...props} />;
export const Text = (props) => <Typography variant="body" {...props} />;
export const FormLabel = (props) => <Typography variant="label" {...props} />;
export const HelperText = (props) => <Typography variant="helper" {...props} />;
export const ErrorText = (props) => <Typography variant="error" {...props} />;
export const StatValue = (props) => <Typography variant="statValue" {...props} />;

export default Typography;
