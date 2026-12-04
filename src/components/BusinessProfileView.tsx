import { AlertCircle, ArrowLeft, ArrowRight, Check, ImagePlus, LoaderCircle, Upload, X } from 'lucide-react';
import { ChangeEvent, FormEvent, ReactNode, useState } from 'react';
import { BusinessProfile, OnboardingProfile, PersonalProfile } from '../types/assistant';
import { PhoneNumberInput } from './PhoneNumberInput';
import { supabase } from '../lib/supabase';

interface BusinessProfileViewProps {
  mode: 'onboarding' | 'settings';
  profile: OnboardingProfile;
  userId: string;
  onSave: (personal: PersonalProfile, business: BusinessProfile) => Promise<void>;
  onEmailChange: (email: string) => Promise<void>;
  onCancel?: () => void;
}

const EMPTY_BUSINESS: BusinessProfile = {
  name: '',
  category: '',
  description: '',
  logoUrl: '',
  tagline: '',
  address: '',
  city: '',
  country: '',
  businessPhone: '',
  businessEmail: '',
  websiteUrl: '',
  offersDelivery: false,
  deliveryInfo: '',
  openingHours: '',
  deliveryRadius: '',
  operatorName: '',
  operatorRole: '',
  operatorAvatarUrl: '',
  phoneDisplay: '',
  whatsappNumber: '',
  wabaId: '',
  phoneNumberId: '',
};

const STEPS = ['Your details', 'Business', 'Contact & hours', 'WhatsApp setup'];

function Field({
  label,
  required,
  children,
}: {
  label: string;
  required?: boolean;
  children: ReactNode;
}) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-sm font-medium text-slate-700">
        {label} {required ? <span className="text-red-600">*</span> : <span className="text-slate-400">(optional)</span>}
      </span>
      {children}
    </label>
  );
}

const inputClassName =
  'w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-700';

export function BusinessProfileView({
  mode,
  profile,
  userId,
  onSave,
  onEmailChange,
  onCancel,
}: BusinessProfileViewProps) {
  const [personal, setPersonal] = useState<PersonalProfile>(profile.personal);
  const [business, setBusiness] = useState<BusinessProfile>(profile.business || { ...EMPTY_BUSINESS });
  const [deliveryConfirmed, setDeliveryConfirmed] = useState<boolean | null>(
    profile.business ? profile.business.offersDelivery : null
  );
  const [step, setStep] = useState(0);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [emailToUpdate, setEmailToUpdate] = useState(profile.personal.email);
  const [emailMessage, setEmailMessage] = useState<string | null>(null);

  const updateBusiness = (key: keyof BusinessProfile, value: string | boolean) => {
    setBusiness((current) => ({ ...current, [key]: value }));
  };

  const handleLogoUpload = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
      setErrorMessage('Choose a PNG, JPEG, or WebP logo.');
      return;
    }
    if (file.size > 3 * 1024 * 1024) {
      setErrorMessage('Logo files must be 3 MB or smaller.');
      return;
    }
    if (!supabase) {
      setErrorMessage('Logo storage is unavailable because Supabase is not configured.');
      return;
    }

    setUploading(true);
    setErrorMessage(null);
    try {
      const extension = file.type === 'image/jpeg' ? 'jpg' : file.type.split('/')[1];
      const objectPath = `${userId}/${crypto.randomUUID()}.${extension}`;
      const { error } = await supabase.storage.from('business-logos').upload(objectPath, file, {
        contentType: file.type,
        upsert: false,
      });
      if (error) throw error;
      const { data } = supabase.storage.from('business-logos').getPublicUrl(objectPath);
      updateBusiness('logoUrl', data.publicUrl);
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : 'Logo upload failed.');
    } finally {
      setUploading(false);
    }
  };

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setErrorMessage(null);
    if (step < STEPS.length - 1) {
      setStep((current) => current + 1);
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    if (deliveryConfirmed === null) {
      setErrorMessage('Confirm whether your business offers delivery.');
      return;
    }

    setSaving(true);
    try {
      await onSave(personal, {
        ...business,
        offersDelivery: deliveryConfirmed,
        deliveryRadius: business.deliveryInfo,
        phoneDisplay: business.businessPhone,
      });
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : 'Could not save your profile.');
    } finally {
      setSaving(false);
    }
  };

  const submitEmailChange = async () => {
    const email = emailToUpdate.trim();
    if (!email || email === profile.personal.email) return;
    setEmailMessage(null);
    setErrorMessage(null);
    try {
      await onEmailChange(email);
      setEmailMessage('A confirmation link has been sent to the new email address. Your current email stays active until confirmed.');
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : 'Could not request an email change.');
    }
  };

  const textInput = (
    key: keyof BusinessProfile,
    label: string,
    options: { required?: boolean; type?: string; maxLength?: number; placeholder?: string } = {}
  ) => (
    <Field label={label} required={options.required}>
      <input
        type={options.type || 'text'}
        required={options.required}
        maxLength={options.maxLength}
        value={String(business[key] || '')}
        placeholder={options.placeholder}
        onChange={(event) => updateBusiness(key, event.target.value)}
        className={inputClassName}
      />
    </Field>
  );

  return (
    <main className="mx-auto w-full max-w-3xl px-4 py-8 sm:px-6">
      <div className="mb-6">
        <p className="text-xs font-semibold uppercase tracking-[0.16em] text-emerald-800">
          {mode === 'onboarding' ? 'Workspace setup' : 'Business settings'}
        </p>
        <h1 className="mt-2 text-2xl font-bold tracking-tight text-slate-950 sm:text-3xl">
          {mode === 'onboarding' ? 'Set up your business workspace' : 'Edit your profile'}
        </h1>
        <p className="mt-2 text-sm text-slate-600">
          {mode === 'onboarding'
            ? 'Enter your real business information. Required details are marked; optional fields stay blank until you add them.'
            : 'Update the details associated with your workspace. Changes are saved to your account.'}
        </p>
      </div>

      <div className="mb-6 grid grid-cols-4 gap-2" aria-label="Onboarding progress">
        {STEPS.map((title, index) => (
          <div key={title} className="min-w-0">
            <div className={`mb-2 h-1.5 rounded-full ${index <= step ? 'bg-emerald-700' : 'bg-slate-200'}`} />
            <span className={`text-[11px] sm:text-xs ${index === step ? 'font-semibold text-emerald-900' : 'text-slate-500'}`}>
              {title}
            </span>
          </div>
        ))}
      </div>

      <form onSubmit={submit} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-8">
        {step === 0 && (
          <section className="space-y-5">
            <div>
              <h2 className="text-lg font-semibold text-slate-900">Your contact details</h2>
              <p className="mt-1 text-sm text-slate-600">These details came from registration. Confirm or update your name and phone.</p>
            </div>
            <Field label="Full name" required>
              <input
                autoComplete="name"
                required
                maxLength={120}
                value={personal.fullName}
                onChange={(event) => setPersonal((current) => ({ ...current, fullName: event.target.value }))}
                className={inputClassName}
              />
            </Field>
            <Field label="Phone number" required>
              <PhoneNumberInput
                id="personal-phone"
                required
                value={personal.phone}
                onChange={(value) => setPersonal((current) => ({ ...current, phone: value }))}
              />
            </Field>
            <Field label="Account email" required>
              <input type="email" required readOnly value={profile.personal.email} className={`${inputClassName} bg-slate-50 text-slate-600`} />
            </Field>
          </section>
        )}

        {step === 1 && (
          <section className="space-y-5">
            <div>
              <h2 className="text-lg font-semibold text-slate-900">Business information</h2>
              <p className="mt-1 text-sm text-slate-600">Add the details customers should associate with your business.</p>
            </div>
            {textInput('name', 'Business name', { required: true, maxLength: 120 })}
            {textInput('category', 'Business category', { required: true, maxLength: 80, placeholder: 'Enter your category' })}
            <Field label="Business description" required>
              <textarea
                required
                maxLength={3000}
                rows={4}
                value={business.description}
                onChange={(event) => updateBusiness('description', event.target.value)}
                className={inputClassName}
              />
            </Field>
            <div>
              <span className="mb-1.5 block text-sm font-medium text-slate-700">Business logo <span className="text-slate-400">(optional)</span></span>
              <span className="flex flex-wrap items-center gap-3">
                <span className="flex h-16 w-16 items-center justify-center overflow-hidden rounded-xl border border-slate-200 bg-slate-50">
                  {business.logoUrl ? (
                    <img src={business.logoUrl} alt="Business logo preview" className="h-full w-full object-contain" />
                  ) : (
                    <ImagePlus className="h-6 w-6 text-slate-400" />
                  )}
                </span>
                <span className="flex flex-wrap gap-2">
                  <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-slate-300 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50">
                    {uploading ? <LoaderCircle className="h-3.5 w-3.5 animate-spin" /> : <Upload className="h-3.5 w-3.5" />}
                    {uploading ? 'Uploading…' : 'Upload image'}
                    <input type="file" accept="image/png,image/jpeg,image/webp" disabled={uploading} onChange={handleLogoUpload} className="sr-only" />
                  </label>
                  {business.logoUrl && (
                    <button type="button" onClick={() => updateBusiness('logoUrl', '')} className="inline-flex items-center gap-1 rounded-lg px-3 py-2 text-xs font-medium text-slate-600 hover:bg-slate-100">
                      <X className="h-3.5 w-3.5" /> Remove
                    </button>
                  )}
                </span>
              </span>
              <span className="mt-2 block text-xs text-slate-500">PNG, JPEG, or WebP up to 3 MB. Optional.</span>
            </div>
          </section>
        )}

        {step === 2 && (
          <section className="space-y-5">
            <div>
              <h2 className="text-lg font-semibold text-slate-900">Contact, location & hours</h2>
              <p className="mt-1 text-sm text-slate-600">Enter your business contact details and service information.</p>
            </div>
            {textInput('address', 'Business address', { required: true, maxLength: 255 })}
            <div className="grid gap-5 sm:grid-cols-2">
              {textInput('city', 'City', { required: true, maxLength: 100 })}
              {textInput('country', 'Country', { required: true, maxLength: 100 })}
            </div>
            <div className="grid gap-5 sm:grid-cols-2">
              <Field label="Business phone number" required>
                <PhoneNumberInput
                  id="business-phone"
                  required
                  value={business.businessPhone}
                  onChange={(value) => updateBusiness('businessPhone', value)}
                />
              </Field>
              {textInput('businessEmail', 'Business email', { required: true, type: 'email', maxLength: 254 })}
            </div>
            <Field label="Opening hours" required>
              <textarea
                required
                maxLength={500}
                rows={3}
                value={business.openingHours}
                onChange={(event) => updateBusiness('openingHours', event.target.value)}
                placeholder="Enter your opening days and hours"
                className={inputClassName}
              />
            </Field>
            {textInput('websiteUrl', 'Website URL', { type: 'url', maxLength: 500, placeholder: 'https://' })}
            <fieldset>
              <legend className="mb-2 text-sm font-medium text-slate-700">Does your business offer delivery? <span className="text-red-600">*</span></legend>
              <div className="flex gap-5">
                {[
                  { value: true, label: 'Yes' },
                  { value: false, label: 'No' },
                ].map((option) => (
                  <label key={option.label} className="inline-flex items-center gap-2 text-sm text-slate-700">
                    <input
                      type="radio"
                      name="offers-delivery"
                      required
                      checked={deliveryConfirmed === option.value}
                      onChange={() => {
                        setDeliveryConfirmed(option.value);
                        if (!option.value) updateBusiness('deliveryInfo', '');
                      }}
                      className="accent-emerald-800"
                    />
                    {option.label}
                  </label>
                ))}
              </div>
            </fieldset>
            {deliveryConfirmed && (
              <Field label="Delivery information" required>
                <textarea
                  required
                  maxLength={1000}
                  rows={3}
                  value={business.deliveryInfo}
                  onChange={(event) => updateBusiness('deliveryInfo', event.target.value)}
                  placeholder="Describe coverage, fees, and delivery terms"
                  className={inputClassName}
                />
              </Field>
            )}
          </section>
        )}

        {step === 3 && (
          <section className="space-y-5">
            <div>
              <h2 className="text-lg font-semibold text-slate-900">Business operator & WhatsApp</h2>
              <p className="mt-1 text-sm text-slate-600">Enter your own operator details and Meta WhatsApp Business identifiers.</p>
            </div>
            <div className="grid gap-5 sm:grid-cols-2">
              {textInput('operatorName', 'Business operator name', { required: true, maxLength: 120 })}
              {textInput('operatorRole', 'Operator designation', { required: true, maxLength: 120 })}
            </div>
            <Field label="Business WhatsApp number" required>
              <PhoneNumberInput
                id="whatsapp-number"
                required
                value={business.whatsappNumber}
                onChange={(value) => updateBusiness('whatsappNumber', value)}
              />
            </Field>
            {textInput('wabaId', 'WhatsApp Business Account ID', { required: true, maxLength: 128 })}
            {textInput('phoneNumberId', 'WhatsApp Phone Number ID', { required: true, maxLength: 128 })}
            <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs leading-relaxed text-amber-900">
              WhatsApp IDs are not generated for you. Enter the identifiers from your Meta Business account. The platform will not send messages until the required server-side integration credentials are configured.
            </div>
          </section>
        )}

        {errorMessage && (
          <p role="alert" className="mt-5 flex items-start gap-2 rounded-lg bg-red-50 px-3 py-2.5 text-sm text-red-800">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" /> {errorMessage}
          </p>
        )}
        {emailMessage && <p role="status" className="mt-4 rounded-lg bg-emerald-50 px-3 py-2.5 text-sm text-emerald-900">{emailMessage}</p>}

        <div className="mt-7 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-5">
          <div className="flex gap-2">
            {step > 0 ? (
              <button type="button" onClick={() => setStep((current) => current - 1)} className="inline-flex items-center gap-2 rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50">
                <ArrowLeft className="h-4 w-4" /> Back
              </button>
            ) : onCancel ? (
              <button type="button" onClick={onCancel} className="rounded-lg px-3.5 py-2.5 text-sm font-medium text-slate-600 hover:bg-slate-100">Cancel</button>
            ) : null}
          </div>
          <button type="submit" disabled={saving || uploading} className="inline-flex items-center gap-2 rounded-lg bg-emerald-800 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-900 disabled:opacity-50">
            {saving ? <LoaderCircle className="h-4 w-4 animate-spin" /> : step === STEPS.length - 1 ? <Check className="h-4 w-4" /> : null}
            {saving ? 'Saving…' : step === STEPS.length - 1 ? mode === 'onboarding' ? 'Complete setup' : 'Save changes' : 'Continue'}
            {!saving && step < STEPS.length - 1 && <ArrowRight className="h-4 w-4" />}
          </button>
        </div>
      </form>

      {mode === 'settings' && step === 0 && (
        <div className="mt-4 rounded-xl border border-slate-200 bg-white p-4">
          <Field label="New account email">
            <input type="email" value={emailToUpdate} onChange={(event) => setEmailToUpdate(event.target.value)} className={inputClassName} />
          </Field>
          <p className="mt-2 text-xs text-slate-500">Supabase sends a verification link before the account email is changed.</p>
          <button type="button" onClick={() => void submitEmailChange()} disabled={!emailToUpdate.trim() || emailToUpdate === profile.personal.email} className="mt-3 rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50">
            Request email change
          </button>
        </div>
      )}
    </main>
  );
}
