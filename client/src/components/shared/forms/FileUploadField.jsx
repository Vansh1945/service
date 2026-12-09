import React, { useId, useRef } from 'react';
import { Upload, X, File as FileIcon } from 'lucide-react';
import FormFieldWrapper from './FormFieldWrapper';

/**
 * Reusable file upload field supporting drag-and-drop / click selection and file preview.
 */
const FileUploadField = ({
  label,
  name,
  value,
  onChange,
  accept,
  multiple = false,
  required = false,
  disabled = false,
  error,
  helperText,
  placeholder = 'Click to upload or select a file',
  className = '',
  id,
}) => {
  const autoId = useId();
  const fieldId = id || name || autoId;
  const inputRef = useRef(null);

  const handleFileChange = (e) => {
    if (disabled) return;
    const files = e.target.files;
    if (!files || files.length === 0) return;
    if (onChange) {
      onChange(multiple ? Array.from(files) : files[0], e);
    }
  };

  const handleClear = (e) => {
    e.stopPropagation();
    if (inputRef.current) inputRef.current.value = '';
    if (onChange) onChange(multiple ? [] : null);
  };

  const fileNames = Array.isArray(value)
    ? value.map((f) => f?.name || String(f)).join(', ')
    : value?.name || (typeof value === 'string' ? value : '');

  return (
    <FormFieldWrapper
      label={label}
      htmlFor={fieldId}
      required={required}
      error={error}
      helperText={helperText}
      className={className}
    >
      <div
        onClick={() => !disabled && inputRef.current?.click()}
        className={`flex items-center justify-between gap-3 px-3.5 py-2.5 bg-surface border border-dashed rounded-xl transition-colors ${
          disabled
            ? 'bg-neutral-50 border-neutral-200 cursor-not-allowed opacity-60'
            : 'border-neutral-300 hover:border-primary hover:bg-primary/5 cursor-pointer'
        } ${error ? 'border-danger' : ''}`}
      >
        <input
          ref={inputRef}
          id={fieldId}
          name={name}
          type="file"
          accept={accept}
          multiple={multiple}
          disabled={disabled}
          onChange={handleFileChange}
          className="hidden"
        />
        <div className="flex items-center gap-2.5 min-w-0">
          {fileNames ? (
            <FileIcon className="w-4 h-4 text-primary shrink-0" />
          ) : (
            <Upload className="w-4 h-4 text-neutral-400 shrink-0" />
          )}
          <span className={`text-sm truncate ${fileNames ? 'text-secondary font-medium' : 'text-neutral-400'}`}>
            {fileNames || placeholder}
          </span>
        </div>
        {fileNames && !disabled && (
          <button
            type="button"
            onClick={handleClear}
            aria-label="Clear selected file"
            className="p-1 rounded-md text-neutral-400 hover:text-danger hover:bg-danger/10 shrink-0"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        )}
      </div>
    </FormFieldWrapper>
  );
};

export default FileUploadField;
