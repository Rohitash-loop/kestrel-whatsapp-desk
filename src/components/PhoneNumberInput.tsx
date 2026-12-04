import { getCountries, getCountryCallingCode, parsePhoneNumberFromString, type CountryCode } from 'libphonenumber-js';
import { useEffect, useRef, useState } from 'react';

const countries = getCountries();
const countrySet = new Set<string>(countries);
const countryNames = new Intl.DisplayNames(['en'], { type: 'region' });

const countryOptions = countries
  .map((country) => ({
    country,
    name: countryNames.of(country) || country,
    callingCode: getCountryCallingCode(country),
  }))
  .sort((left, right) => left.name.localeCompare(right.name));

function getDefaultCountry(): CountryCode {
  const region = typeof navigator === 'undefined'
    ? undefined
    : new Intl.Locale(navigator.language).region;
  return region && isCountryCode(region) ? region : 'US';
}

function isCountryCode(value: string): value is CountryCode {
  return countrySet.has(value);
}

function getCountryFromValue(value: string, fallback: CountryCode): CountryCode {
  const parsed = parsePhoneNumberFromString(value);
  return parsed?.country && isCountryCode(parsed.country) ? parsed.country : fallback;
}

function getNationalNumber(value: string): string {
  const parsed = parsePhoneNumberFromString(value);
  return parsed ? parsed.nationalNumber : value;
}

interface PhoneNumberInputProps {
  id: string;
  value: string;
  onChange: (value: string) => void;
  required?: boolean;
  autoComplete?: string;
  maxLength?: number;
}

export function PhoneNumberInput({
  id,
  value,
  onChange,
  required = false,
  autoComplete = 'tel',
  maxLength = 30,
}: PhoneNumberInputProps) {
  const [country, setCountry] = useState<CountryCode>(() => getCountryFromValue(value, getDefaultCountry()));
  const [nationalNumber, setNationalNumber] = useState(() => getNationalNumber(value));
  const lastEmittedValue = useRef<string | null>(null);

  useEffect(() => {
    if (lastEmittedValue.current === value) {
      lastEmittedValue.current = null;
      return;
    }

    const parsed = parsePhoneNumberFromString(value);
    if (parsed?.country && isCountryCode(parsed.country)) setCountry(parsed.country);
    setNationalNumber(parsed ? parsed.nationalNumber : value);
  }, [value]);

  const emitChange = (nextCountry: CountryCode, nextNationalNumber: string) => {
    const digits = nextNationalNumber.replace(/\D/g, '');
    const parsed = digits ? parsePhoneNumberFromString(digits, nextCountry) : undefined;
    const nextValue = parsed?.number || (digits ? `+${getCountryCallingCode(nextCountry)}${digits}` : '');
    lastEmittedValue.current = nextValue;
    onChange(nextValue);
  };

  return (
    <div className="grid grid-cols-[minmax(0,1.35fr)_minmax(0,1.65fr)] gap-2">
      <select
        aria-label="Country calling code"
        value={country}
        onChange={(event) => {
          const nextCountry = event.target.value;
          if (!isCountryCode(nextCountry)) return;
          setCountry(nextCountry);
          emitChange(nextCountry, nationalNumber);
        }}
        className="min-w-0 rounded-lg border border-slate-300 bg-white px-2 py-2.5 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-700"
      >
        {countryOptions.map((option) => (
          <option key={option.country} value={option.country}>
            {option.name} (+{option.callingCode})
          </option>
        ))}
      </select>
      <input
        id={id}
        type="tel"
        inputMode="tel"
        autoComplete={autoComplete}
        required={required}
        maxLength={maxLength}
        value={nationalNumber}
        onChange={(event) => {
          const nextNationalNumber = event.target.value;
          setNationalNumber(nextNationalNumber);
          emitChange(country, nextNationalNumber);
        }}
        className="min-w-0 w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-700"
      />
    </div>
  );
}
