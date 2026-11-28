import { forwardRef, useId } from 'react';

/** Pakai: <Select label="Metode"><option value="tunai">Tunai</option></Select> */
const Select = forwardRef(function Select({ label, error, className = '', id, children, ...rest }, ref) {
  const auto = useId();
  const selectId = id ?? auto;
  return (
    <div className={className}>
      {label && (
        <label htmlFor={selectId} className="mb-1 block text-sm font-medium text-slate-700">
          {label}
        </label>
      )}
      <select
        ref={ref}
        id={selectId}
        aria-invalid={error ? true : undefined}
        className={`min-h-[44px] w-full rounded-lg border bg-white px-3 py-2 text-base text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500 disabled:bg-slate-100 ${error ? 'border-red-500' : 'border-slate-300'}`}
        {...rest}
      >
        {children}
      </select>
      {error && <p className="mt-1 text-sm text-red-600">{error}</p>}
    </div>
  );
});
export default Select;
